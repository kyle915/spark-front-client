import React, { Suspense, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { AlertTriangle, Check, Copy, MessageSquare } from "lucide-react";
import ErrorBoundary from "@/components/ErrorBoundary";
import { RecapAiQaQuery } from "@/api/queries/RecapAiQaQueries";
import type { RecapAiQaQueriesSummaryQuery as QaQueryType } from "@api/queries/__generated__/RecapAiQaQueriesSummaryQuery.graphql";
import { RunRecapAiQaMutation } from "@/api/mutations/RecapOpsQaMutations";
import type { RecapOpsQaMutationsSummarizeMutation as SummarizeMutType } from "@api/mutations/__generated__/RecapOpsQaMutationsSummarizeMutation.graphql";
import { useAlertStore } from "@/store/alertStore";

export type QaData = {
  whatHappened: string;
  followUpQuestion: string;
  cached: boolean;
  source: string;
  looksOff: ReadonlyArray<{ code: string; label: string; severity: string }>;
  visualQaNotes?: ReadonlyArray<string>;
  moderationFlags?: ReadonlyArray<string>;
  safetyWarning?: string;
};

const RecapAiQaView: React.FC<{
  recapId: string;
  isCustom: boolean;
  compact?: boolean;
  initialSummary: QaData | null;
}> = ({ recapId, isCustom, compact = false, initialSummary }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [generated, setGenerated] = useState<{
    forRecapId: string;
    data: QaData;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [commitSummarize, summarizing] = useMutation<SummarizeMutType>(RunRecapAiQaMutation);

  const qa: QaData | null =
    (generated && generated.forRecapId === recapId ? generated.data : null) ??
    initialSummary ??
    null;

  const handleRun = () => {
    commitSummarize({
      variables: { recapId, isCustom },
      onCompleted: (res) => {
        if (res.summarizeRecap) {
          setGenerated({ forRecapId: recapId, data: res.summarizeRecap });
        } else {
          showAlert("Could not generate AI QA check for this recap.", "warning");
        }
      },
      onError: () => showAlert("Could not run AI QA check right now.", "error"),
    });
  };

  const handleCopyFollowUp = async () => {
    if (!qa?.followUpQuestion) return;
    try {
      await navigator.clipboard.writeText(qa.followUpQuestion);
      setCopied(true);
      showAlert("Follow-up prompt copied.", "success");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showAlert("Could not copy follow-up prompt.", "warning");
    }
  };

  return (
    <div
      className={compact ? "rounded-xl p-3 space-y-2" : "spark-card p-4 space-y-2.5"}
      style={{
        background: "var(--spark-surface-2, var(--spark-surface))",
        border: "1px solid var(--spark-border)",
      }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
          <MessageSquare size={13} strokeWidth={1.65} style={{ color: "var(--spark-lime)" }} />
          <span>AI QA Check</span>
          {qa ? (
            <span className="chip chip-sm chip-muted">
              {qa.source === "model" ? "AI" : "Rules"}
            </span>
          ) : null}
        </span>

        {!qa ? (
          <button
            type="button"
            disabled={summarizing}
            onClick={handleRun}
            className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <MessageSquare size={12} strokeWidth={1.65} />
            {summarizing ? "Analyzing…" : "Run AI QA"}
          </button>
        ) : null}
      </div>

      {qa ? (
        <div className="space-y-2 text-xs">
          {(qa.safetyWarning || (qa.moderationFlags && qa.moderationFlags.length > 0)) ? (
            <div
              role="alert"
              className="rounded-lg p-2.5 flex items-start gap-2"
              style={{
                background: "rgba(239, 90, 42, 0.12)",
                border: "1px solid rgba(239, 90, 42, 0.45)",
                color: "var(--spark-orange)",
              }}
            >
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="m-0 font-semibold">
                  {qa.safetyWarning || "Content safety check flagged this recap for staff review before client approval."}
                </p>
                {qa.moderationFlags && qa.moderationFlags.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {qa.moderationFlags.map((cat) => (
                      <span key={cat} className="chip chip-sm chip-orange">
                        {cat}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {qa.whatHappened ? (
            <p className="m-0 leading-relaxed" style={{ color: "var(--spark-text)" }}>
              {qa.whatHappened}
            </p>
          ) : null}

          {qa.looksOff.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {qa.looksOff.map((flag) => (
                <span
                  key={flag.code}
                  className={
                    flag.severity === "high"
                      ? "chip chip-sm chip-orange"
                      : "chip chip-sm chip-gold"
                  }
                >
                  <AlertTriangle size={11} />
                  {flag.label}
                </span>
              ))}
            </div>
          ) : (
            <p className="m-0" style={{ color: "var(--spark-lime)" }}>
              No AI anomalies flagged.
            </p>
          )}

          {qa.visualQaNotes && qa.visualQaNotes.length > 0 ? (
            <div
              className="rounded-lg p-2.5 space-y-1"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <p className="m-0 mono text-[10px] font-semibold" style={{ color: "var(--spark-text-meta)" }}>
                VISUAL QA ACROSS PHOTOS
              </p>
              <ul className="m-0 pl-4 space-y-0.5" style={{ color: "var(--spark-text-secondary)" }}>
                {qa.visualQaNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {qa.followUpQuestion ? (
            <div
              className="rounded-lg p-2.5 flex items-start justify-between gap-2"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <p className="m-0 flex-1" style={{ color: "var(--spark-text-secondary)" }}>
                <strong style={{ color: "var(--spark-text)" }}>Suggested BA follow-up: </strong>
                {qa.followUpQuestion}
              </p>
              <button
                type="button"
                onClick={() => void handleCopyFollowUp()}
                className="spark-btn-ghost !py-1 !px-2 !text-[11px] inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copied ? <Check size={11} /> : <Copy size={11} />}
                <span>{copied ? "Copied" : "Copy follow-up"}</span>
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
          Summarize field outcomes, spot photo/number anomalies, and draft a BA follow-up in 1 click.
        </p>
      )}
    </div>
  );
};

const RecapAiQaInner: React.FC<{
  recapId: string;
  isCustom: boolean;
  compact?: boolean;
}> = ({ recapId, isCustom, compact = false }) => {
  const data = useLazyLoadQuery<QaQueryType>(
    RecapAiQaQuery,
    { recapId, isCustom },
    { fetchPolicy: "store-or-network" },
  );
  return (
    <RecapAiQaView
      recapId={recapId}
      isCustom={isCustom}
      compact={compact}
      initialSummary={data.recapReviewerSummary ?? null}
    />
  );
};

export const RecapAiQaCard: React.FC<{
  recapId: string;
  isCustom: boolean;
  compact?: boolean;
  preloadedSummary?: QaData | null;
  preloadedReady?: boolean;
  preloadedPending?: boolean;
}> = ({
  recapId,
  isCustom,
  compact = false,
  preloadedSummary,
  preloadedReady = false,
  preloadedPending = false,
}) => {
  if (!recapId) return null;
  if (preloadedPending && !preloadedReady) return null;
  return (
    <ErrorBoundary fallback={null}>
      <Suspense fallback={null}>
        {preloadedReady ? (
          <RecapAiQaView
            recapId={recapId}
            isCustom={isCustom}
            compact={compact}
            initialSummary={preloadedSummary ?? null}
          />
        ) : (
          <RecapAiQaInner recapId={recapId} isCustom={isCustom} compact={compact} />
        )}
      </Suspense>
    </ErrorBoundary>
  );
};

export default RecapAiQaCard;

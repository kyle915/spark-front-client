import React, { Suspense, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { AlertTriangle, Check, Copy, MessageSquare } from "lucide-react";
import ErrorBoundary from "@/components/ErrorBoundary";
import { RecapAiQaQuery } from "@/api/queries/RecapAiQaQueries";
import type { RecapAiQaQueriesSummaryQuery as QaQueryType } from "@api/queries/__generated__/RecapAiQaQueriesSummaryQuery.graphql";
import { RunRecapAiQaMutation } from "@/api/mutations/RecapOpsQaMutations";
import type { RecapOpsQaMutationsSummarizeMutation as SummarizeMutType } from "@api/mutations/__generated__/RecapOpsQaMutationsSummarizeMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import {
  humanizeFlagCode,
  humanizeSnakeKeys,
  reconcileMissingPhotoWarning,
} from "./reviewCheckDisplay";

/**
 * Format bare runs of 3+ space-separated integers (e.g. "10 3 0 5") into
 * comma-separated lists ("10, 3, 0, 5") while leaving dates/codes intact.
 */
function formatNumberRuns(text: string): string {
  return text.replace(
    /(?<![\d/-])(\b\d+(?:\s+\d+){2,}\b)(?![\d/-])/g,
    (run) => run.replace(/\s+/g, ", "),
  );
}

/**
 * Clean a hard mid-word slice tail produced by server preview caps (e.g.
 * "... regardi") back to the last clean word boundary with an ellipsis.
 */
function trimMidWordSlice(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length < 220 || /[.!?"'”’…)]$/.test(trimmed)) return trimmed;
  if (!/\s[a-z]{2,}$/.test(trimmed)) return trimmed;
  const lastSpace = trimmed.lastIndexOf(" ");
  if (lastSpace <= 0) return trimmed;
  return `${trimmed.slice(0, lastSpace).replace(/[,;:\s-]+$/, "")}…`;
}

function formatQaProse(
  raw: string,
  presentPhotoCategories?: ReadonlyArray<string> | null,
): string {
  const humanized = formatNumberRuns(humanizeSnakeKeys(raw));
  const reconciled =
    presentPhotoCategories && presentPhotoCategories.length > 0 && /\bmissing\b/i.test(humanized)
      ? humanized
          .split(/(?<=[.!?])\s+/)
          .filter((sentence) => {
            const stripped = sentence.replace(/[.!?]+$/, "").trim();
            if (!/\bmissing\b/i.test(stripped)) return true;
            return reconcileMissingPhotoWarning(stripped, presentPhotoCategories) !== null;
          })
          .join(" ")
      : humanized;
  return trimMidWordSlice(reconciled);
}

/** Staff note from the server: a product on the recap that no photo shows. */
const NOT_SEEN_IN_PHOTOS = "not_seen_in_photos";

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

/** What to tell staff after "Run AI QA", or null when a note came back. */
// eslint-disable-next-line react-refresh/only-export-components
export function problemAfterRun(summary: Pick<QaData, "cached"> | null | undefined): string | null {
  if (!summary) return "Could not generate AI QA check for this recap.";
  if (summary.cached) return null;
  return "The AI note isn't available right now. The card shows what was filed.";
}

const RecapAiQaView: React.FC<{
  recapId: string;
  isCustom: boolean;
  compact?: boolean;
  initialSummary: QaData | null;
  activeFlagCount?: number;
  presentPhotoCategories?: ReadonlyArray<string>;
}> = ({
  recapId,
  isCustom,
  compact = false,
  initialSummary,
  activeFlagCount = 0,
  presentPhotoCategories,
}) => {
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
  const photoNote = qa?.looksOff.find((flag) => flag.code === NOT_SEEN_IN_PHOTOS)?.label;

  const handleRun = () => {
    commitSummarize({
      variables: { recapId, isCustom },
      onCompleted: (res) => {
        if (res.summarizeRecap) {
          setGenerated({ forRecapId: recapId, data: res.summarizeRecap });
        }
        const problem = problemAfterRun(res.summarizeRecap);
        if (problem) showAlert(problem, "warning");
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
      className={compact ? "rounded-xl p-3.5 space-y-2.5" : "spark-card p-5 space-y-3"}
      style={{
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
      }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span
          className="inline-flex items-center gap-1.5 text-sm font-semibold"
          style={{ color: "var(--spark-text)" }}
        >
          <MessageSquare size={14} strokeWidth={1.75} style={{ color: "var(--spark-text-meta)" }} />
          <span>AI QA check</span>
          {qa ? (
            <span className="chip chip-sm chip-muted">
              {qa.source === "model" ? "AI" : "Rules"}
            </span>
          ) : null}
        </span>

        {/* Not cached: no AI note yet, or the recap changed after it was written. */}
        {!qa?.cached ? (
          <button
            type="button"
            disabled={summarizing}
            onClick={handleRun}
            className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <MessageSquare size={12} strokeWidth={1.75} />
            {summarizing ? "Analyzing…" : "Run AI QA"}
          </button>
        ) : null}
      </div>

      {qa ? (
        <div className="flex flex-col gap-2.5 text-xs">
          {(qa.safetyWarning || (qa.moderationFlags && qa.moderationFlags.length > 0)) ? (
            <div
              role="alert"
              className="border-t pt-2.5 flex items-start gap-2"
              style={{
                borderColor: "var(--spark-hairline, var(--spark-border))",
                color: "var(--spark-flag-ink, var(--spark-orange))",
              }}
            >
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <p className="m-0 font-semibold">
                  {qa.safetyWarning || "Content safety check flagged this recap for staff review before the client sees it."}
                </p>
                {qa.moderationFlags && qa.moderationFlags.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {qa.moderationFlags.map((cat) => (
                      <span key={cat} className="chip chip-sm chip-orange">
                        {humanizeFlagCode(cat)}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {(() => {
            const cleanedSummary = qa.whatHappened
              ? formatQaProse(qa.whatHappened, presentPhotoCategories)
              : "";
            return cleanedSummary ? (
              <p className="m-0 leading-relaxed" style={{ color: "var(--spark-text)" }}>
                {cleanedSummary}
              </p>
            ) : null;
          })()}

          {(() => {
            const visibleLooksOff = qa.looksOff
              .filter((flag) => flag.code !== NOT_SEEN_IN_PHOTOS)
              .map((flag) => {
                const rawLabel = humanizeSnakeKeys(flag.label || humanizeFlagCode(flag.code));
                const reconciled =
                  presentPhotoCategories && presentPhotoCategories.length > 0 && /\bmissing\b/i.test(rawLabel)
                    ? reconcileMissingPhotoWarning(rawLabel, presentPhotoCategories)
                    : rawLabel;
                return reconciled ? { ...flag, label: reconciled } : null;
              })
              .filter((f): f is NonNullable<typeof f> => Boolean(f));
            const hasSafetyAlert = Boolean(
              qa.safetyWarning || (qa.moderationFlags && qa.moderationFlags.length > 0),
            );
            if (visibleLooksOff.length > 0) {
              return (
                <div className="flex flex-wrap gap-1.5">
                  {visibleLooksOff.map((flag) => (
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
              );
            }
            if (hasSafetyAlert) {
              return (
                <p
                  className="m-0 font-medium"
                  style={{ color: "var(--spark-flag-ink, var(--spark-orange))" }}
                >
                  Review safety alert above.
                </p>
              );
            }
            if (activeFlagCount > 0) {
              return (
                <p
                  className="m-0 font-medium"
                  style={{ color: "var(--spark-flag-ink, var(--spark-orange))" }}
                >
                  No additional AI anomalies — {activeFlagCount} active review check
                  {activeFlagCount === 1 ? "" : "s"} above.
                </p>
              );
            }
            if (photoNote) return null;
            return (
              <p className="m-0 font-medium" style={{ color: "var(--spark-ok-ink)" }}>
                No AI anomalies flagged.
              </p>
            );
          })()}

          {photoNote ? (
            <p className="m-0" style={{ color: "var(--spark-text-secondary)" }}>
              {photoNote}. It may still have been there.
            </p>
          ) : null}

          {(() => {
            const visibleNotes = (qa.visualQaNotes ?? [])
              .map((note) => formatQaProse(note, presentPhotoCategories))
              .filter(Boolean);
            return visibleNotes.length > 0 ? (
              <div
                className="border-t pt-2.5 space-y-1"
                style={{
                  borderColor: "var(--spark-hairline, var(--spark-border))",
                }}
              >
                <p className="m-0 mono text-xs font-semibold" style={{ color: "var(--spark-text-meta)" }}>
                  Visual QA across photos
                </p>
                <ul className="m-0 pl-4 list-disc space-y-0.5" style={{ color: "var(--spark-text-secondary)" }}>
                  {visibleNotes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>
            ) : null;
          })()}

          {qa.followUpQuestion ? (
            <div
              className="border-t pt-2.5 flex items-start justify-between gap-2"
              style={{
                borderColor: "var(--spark-hairline, var(--spark-border))",
              }}
            >
              <p className="m-0 flex-1" style={{ color: "var(--spark-text-secondary)" }}>
                <strong style={{ color: "var(--spark-text)" }}>Suggested BA follow-up: </strong>
                {formatQaProse(qa.followUpQuestion, presentPhotoCategories)}
              </p>
              <button
                type="button"
                onClick={() => void handleCopyFollowUp()}
                className="spark-btn-ghost !py-1 !px-2 !text-xs inline-flex items-center gap-1 shrink-0 cursor-pointer"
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
  activeFlagCount?: number;
  presentPhotoCategories?: ReadonlyArray<string>;
}> = ({ recapId, isCustom, compact = false, activeFlagCount = 0, presentPhotoCategories }) => {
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
      activeFlagCount={activeFlagCount}
      presentPhotoCategories={presentPhotoCategories}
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
  activeFlagCount?: number;
  presentPhotoCategories?: ReadonlyArray<string>;
}> = ({
  recapId,
  isCustom,
  compact = false,
  preloadedSummary,
  preloadedReady = false,
  preloadedPending = false,
  activeFlagCount = 0,
  presentPhotoCategories,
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
            activeFlagCount={activeFlagCount}
            presentPhotoCategories={presentPhotoCategories}
          />
        ) : (
          <RecapAiQaInner
            recapId={recapId}
            isCustom={isCustom}
            compact={compact}
            activeFlagCount={activeFlagCount}
            presentPhotoCategories={presentPhotoCategories}
          />
        )}
      </Suspense>
    </ErrorBoundary>
  );
};

export default RecapAiQaCard;

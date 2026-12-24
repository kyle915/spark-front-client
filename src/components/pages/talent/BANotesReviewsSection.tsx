import React, { useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { FileText, Star, Trash2 } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import SparkConfirm from "@/shared/SparkConfirm";
import { AmbassadorNotesReviewsQuery } from "@/api/queries/TalentPoolsAndNotesQueries";
import type { TalentPoolsAndNotesQueriesNotesReviewsQuery as NotesReviewsQueryType } from "@api/queries/__generated__/TalentPoolsAndNotesQueriesNotesReviewsQuery.graphql";
import {
  CreateAmbassadorNoteMutation,
  CreateAmbassadorReviewMutation,
  DeleteAmbassadorNoteMutation,
  DeleteAmbassadorReviewMutation,
} from "@/api/mutations/TalentPoolsAndNotesMutations";
import type { TalentPoolsAndNotesMutationsCreateNoteMutation as CreateNoteType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsCreateNoteMutation.graphql";
import type { TalentPoolsAndNotesMutationsDeleteNoteMutation as DeleteNoteType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsDeleteNoteMutation.graphql";
import type { TalentPoolsAndNotesMutationsCreateReviewMutation as CreateReviewType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsCreateReviewMutation.graphql";
import type { TalentPoolsAndNotesMutationsDeleteReviewMutation as DeleteReviewType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsDeleteReviewMutation.graphql";

const labelMini: React.CSSProperties = {
  fontFamily: "var(--font-mono, monospace)",
  fontSize: 12,
  color: "var(--spark-text-meta)",
};

export const BANotesReviewsSection: React.FC<{
  ambassadorId: string;
  /** Goes up with each "Try again", so the retry reaches the server. */
  attempt?: number;
}> = ({ ambassadorId, attempt = 0 }) => {
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [fetchKey, setFetchKey] = useState(0);
  const [noteDraft, setNoteDraft] = useState("");
  const [reviewScore, setReviewScore] = useState(5);
  const [reviewDraft, setReviewDraft] = useState("");
  const [deleting, setDeleting] = useState<{ kind: "note" | "review"; id: string } | null>(null);

  const data = useLazyLoadQuery<NotesReviewsQueryType>(
    AmbassadorNotesReviewsQuery,
    { ambassadorId, tenantId: tenantId || null },
    {
      fetchPolicy: fetchKey + attempt === 0 ? "store-and-network" : "network-only",
      fetchKey: `${attempt}.${fetchKey}`,
    },
  );

  const [commitCreateNote, savingNote] = useMutation<CreateNoteType>(
    CreateAmbassadorNoteMutation,
  );
  const [commitDeleteNote, deletingNote] = useMutation<DeleteNoteType>(
    DeleteAmbassadorNoteMutation,
  );
  const [commitCreateReview, savingReview] = useMutation<CreateReviewType>(
    CreateAmbassadorReviewMutation,
  );
  const [commitDeleteReview, deletingReview] = useMutation<DeleteReviewType>(
    DeleteAmbassadorReviewMutation,
  );

  const notes = useMemo(
    () =>
      (data.ambassadorNotes?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)),
    [data.ambassadorNotes],
  );
  const reviews = useMemo(
    () =>
      (data.ambassadorReviews?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)),
    [data.ambassadorReviews],
  );

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteDraft.trim()) return;
    commitCreateNote({
      variables: {
        input: {
          ambassadorId,
          tenantId: tenantId || null,
          note: noteDraft.trim(),
        },
      },
      onCompleted: (res) => {
        if (res.createAmbassadorNote?.success) {
          setNoteDraft("");
          setFetchKey((k) => k + 1);
          showAlert("Internal note saved.", "success");
        } else {
          showAlert(res.createAmbassadorNote?.message || "Could not save note.", "error");
        }
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const handleDeleteNote = (noteId: string) => {
    commitDeleteNote({
      variables: { input: { noteId } },
      onCompleted: (res) => {
        setDeleting(null);
        // Also after a refusal: someone else may have deleted it already.
        setFetchKey((k) => k + 1);
        if (res.deleteAmbassadorNote?.success) {
          showAlert("Note deleted.", "success");
        } else {
          showAlert(res.deleteAmbassadorNote?.message || "Could not delete note.", "error");
        }
      },
      onError: (err) => {
        setDeleting(null);
        showAlert(err.message, "error");
      },
    });
  };

  const handleAddReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewDraft.trim()) return;
    commitCreateReview({
      variables: {
        input: {
          ambassadorId,
          tenantId: tenantId || null,
          score: reviewScore,
          review: reviewDraft.trim(),
        },
      },
      onCompleted: (res) => {
        if (res.createAmbassadorReview?.success) {
          setReviewDraft("");
          setReviewScore(5);
          setFetchKey((k) => k + 1);
          showAlert("Post-shift review saved.", "success");
        } else {
          showAlert(
            res.createAmbassadorReview?.message || "Could not save review.",
            "error",
          );
        }
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const handleDeleteReview = (reviewId: string) => {
    commitDeleteReview({
      variables: { input: { reviewId } },
      onCompleted: (res) => {
        setDeleting(null);
        setFetchKey((k) => k + 1);
        if (res.deleteAmbassadorReview?.success) {
          showAlert("Review deleted.", "success");
        } else {
          showAlert(
            res.deleteAmbassadorReview?.message || "Could not delete review.",
            "error",
          );
        }
      },
      onError: (err) => {
        setDeleting(null);
        showAlert(err.message, "error");
      },
    });
  };

  return (
    <div className="mt-5 space-y-5">
      {/* Internal Ops Notes */}
      <div className="space-y-2">
        <p style={labelMini} className="inline-flex items-center gap-1.5">
          <FileText size={12} /> Internal ops notes · {notes.length}
        </p>
        <form onSubmit={handleAddNote} className="flex items-center gap-2">
          <input
            type="text"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="Add private ops note (e.g. reliable lead, has cooler)…"
            className="flex-1 rounded-lg px-3 py-1.5 text-xs"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          />
          <button
            type="submit"
            disabled={savingNote || !noteDraft.trim()}
            className="rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
          >
            {savingNote ? "Saving…" : "Add note"}
          </button>
        </form>
        {notes.length > 0 ? (
          <div className="space-y-1.5">
            {notes.map((n) => (
              <div
                key={n.id}
                className="spark-card p-2.5 flex items-start justify-between gap-2 text-xs"
                style={{ border: "1px solid var(--spark-border)" }}
              >
                <div className="min-w-0">
                  <p className="m-0 whitespace-pre-wrap">{n.note}</p>
                  <p className="m-0 mt-1 text-xs" style={{ color: "var(--spark-text-meta)" }}>
                    {new Date(n.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={deletingNote}
                  onClick={() => setDeleting({ kind: "note", id: n.id })}
                  aria-label="Delete note"
                  className="p-1 opacity-65 hover:opacity-100 cursor-pointer shrink-0"
                  style={{ background: "none", border: "none", color: "var(--spark-orange)" }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Post-Shift Reviews */}
      <div className="space-y-2">
        <p style={labelMini} className="inline-flex items-center gap-1.5">
          <Star size={12} /> Post-shift reviews · {reviews.length}
        </p>
        <form onSubmit={handleAddReview} className="flex flex-wrap items-center gap-2">
          <select
            value={reviewScore}
            onChange={(e) => setReviewScore(Number(e.target.value))}
            aria-label="Review star rating"
            className="rounded-lg px-2 py-1.5 text-xs"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            {[5, 4, 3, 2, 1].map((s) => (
              <option key={s} value={s}>
                {"★".repeat(s)} ({s}/5)
              </option>
            ))}
          </select>
          <input
            type="text"
            value={reviewDraft}
            onChange={(e) => setReviewDraft(e.target.value)}
            placeholder="Shift feedback (punctuality, energy, recap quality)…"
            className="flex-1 min-w-[180px] rounded-lg px-3 py-1.5 text-xs"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          />
          <button
            type="submit"
            disabled={savingReview || !reviewDraft.trim()}
            className="rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            {savingReview ? "Saving…" : "Log review"}
          </button>
        </form>
        {reviews.length > 0 ? (
          <div className="space-y-1.5">
            {reviews.map((r) => (
              <div
                key={r.id}
                className="spark-card p-2.5 flex items-start justify-between gap-2 text-xs"
                style={{ border: "1px solid var(--spark-border)" }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold" style={{ color: "var(--spark-lime)" }}>
                      {r.score ? `★ ${r.score}/5` : "Review"}
                    </span>
                    <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                      {new Date(r.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  {r.review ? <p className="m-0 mt-0.5">{r.review}</p> : null}
                </div>
                <button
                  type="button"
                  disabled={deletingReview}
                  onClick={() => setDeleting({ kind: "review", id: r.id })}
                  aria-label="Delete review"
                  className="p-1 opacity-65 hover:opacity-100 cursor-pointer shrink-0"
                  style={{ background: "none", border: "none", color: "var(--spark-orange)" }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </div>
      {deleting ? (
        <SparkConfirm
          title={`Delete this ${deleting.kind}?`}
          body="It is removed for everyone, and it cannot be brought back."
          confirmLabel={`Delete ${deleting.kind}`}
          tone="danger"
          busy={deletingNote || deletingReview}
          onConfirm={() =>
            deleting.kind === "note"
              ? handleDeleteNote(deleting.id)
              : handleDeleteReview(deleting.id)
          }
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </div>
  );
};

export default BANotesReviewsSection;

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";

export type SignoffStatus =
  | "looks_good"
  | "has_feedback"
  | "need_more_photos"
  | "";

function statusLabelFor(status: SignoffStatus | string | null | undefined) {
  if (status === "looks_good") return "This is great";
  if (status === "has_feedback") return "Client feedback";
  if (status === "need_more_photos") return "Need more photos";
  return null;
}

const OPS_RESOLUTION_PRESETS = [
  "Coached BA & updated store kit",
  "Updated recap numbers",
  "Added store photos",
] as const;

/**
 * Feedback on a recap. A client is never asked to approve or sign off: this
 * only offers a way to say something looks off. Older records can still say
 * "looks_good"; staff see those as history, clients see the plain offer.
 */
export function RecapClientSignoff({
  existingStatus,
  existingComment,
  existingAt,
  resolutionNote,
  resolvedAt,
  resolvedBy,
  busy,
  onSubmit,
  canResolve = false,
  resolving = false,
  onResolve,
  approved = true,
  onApprove,
  approving,
  initialMode = "default",
  readOnly = false,
}: {
  existingStatus?: SignoffStatus | string | null;
  existingComment?: string | null;
  existingAt?: string | null;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
  busy?: boolean;
  onSubmit: (status: "has_feedback", comment: string) => void;
  /** Admin/Ops mode: allow resolving or reopening client feedback right on the recap. */
  canResolve?: boolean;
  resolving?: boolean;
  /** Only staff views pass this. */
  onResolve?: (note: string, reopen?: boolean) => void;
  /**
   * Clients give feedback on an approved recap — it never approves.
   * Brand logins can't load unapproved recaps, so an unapproved one here is
   * an Ignite admin in Client view: offer the real approve instead.
   */
  approved?: boolean;
  onApprove?: () => void;
  approving?: boolean;
  /** "feedback" starts with the box open, for links that ask for it. */
  initialMode?: "default" | "feedback";
  /** Show what was saved without inputs: staff, and clients who can only view. */
  readOnly?: boolean;
}) {
  const serverKey = `${existingStatus ?? ""}|${existingComment ?? ""}|${existingAt ?? ""}`;
  const [comment, setComment] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [manualFeedbackKey, setManualFeedbackKey] = useState<string | null>(
    initialMode === "feedback" ? serverKey : null,
  );
  const [resolutionDraft, setResolutionDraft] = useState(
    (resolutionNote ?? "").trim(),
  );
  const [editingResolution, setEditingResolution] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const cleanResolutionNote = (resolutionNote ?? "").trim();
  const isResolved = Boolean(cleanResolutionNote || resolvedAt);

  const renderResolutionReply = () => {
    if (!isResolved) return null;
    const summary = cleanResolutionNote || "Reviewed by Ignite Ops";
    return (
      <div
        data-testid="recap-feedback-resolution-reply"
        className="mt-3 rounded-xl px-3.5 py-2.5 text-xs"
        style={{
          background: "var(--spark-ok-bg, #e8f2ec)",
          border: "1px solid var(--spark-ok-border, rgba(23, 104, 62, 0.24))",
          color: "var(--spark-ok-ink, #17683e)",
        }}
      >
        <p className="font-semibold m-0">Resolved · {summary}</p>
        {resolvedBy || resolvedAt ? (
          <p className="mono text-xs mt-1 m-0 opacity-80">
            {[
              resolvedBy ? `by ${resolvedBy}` : null,
              resolvedAt ? new Date(resolvedAt).toLocaleString() : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : null}
      </div>
    );
  };

  const done =
    existingStatus === "looks_good" ||
    existingStatus === "has_feedback" ||
    existingStatus === "need_more_photos";
  const isFeedbackOpen =
    !readOnly && approved && manualFeedbackKey === serverKey;

  useEffect(() => {
    if (isFeedbackOpen) {
      textareaRef.current?.focus();
    }
  }, [isFeedbackOpen]);

  if (readOnly) {
    if (!done) return null;
    if (existingStatus === "looks_good" && !onResolve) {
      // The old answer is history, but a reply from Ignite is still theirs to read.
      return isResolved ? (
        <div className="spark-card p-5 [&>div]:mt-0" data-testid="recap-client-feedback-reply">
          {renderResolutionReply()}
        </div>
      ) : null;
    }
    const label = statusLabelFor(existingStatus);
    const showOpsResolver =
      canResolve &&
      Boolean(onResolve) &&
      (existingStatus === "has_feedback" || existingStatus === "need_more_photos");

    return (
      <div
        className="spark-card p-5"
        data-testid="recap-client-signoff-readonly"
        style={{
          borderColor:
            existingStatus === "has_feedback" && !isResolved
              ? "color-mix(in srgb, var(--spark-orange, #ef5a2a) 45%, transparent)"
              : "var(--spark-ok-border, rgba(23, 104, 62, 0.28))",
        }}
      >
        <p
          className="mono text-xs"
          style={{
            color:
              existingStatus === "has_feedback" && !isResolved
                ? "var(--spark-orange, #ef5a2a)"
                : "var(--spark-ok-ink, #17683e)",
          }}
        >
          Client feedback
        </p>
        {existingStatus === "looks_good" ? (
          <div
            className="mt-2 inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold"
            style={{
              background: "var(--spark-ok-bg, #e8f2ec)",
              border: "1px solid var(--spark-ok-border, rgba(23, 104, 62, 0.28))",
              color: "var(--spark-ok-ink, #17683e)",
            }}
          >
            <Check size={13} strokeWidth={2.25} aria-hidden="true" />
            <span>{label}</span>
          </div>
        ) : (
          <p className="mt-2 text-sm font-semibold">{label}</p>
        )}
        {existingComment ? (
          <p
            className="mt-1.5 text-sm"
            style={{ color: "var(--recap-text, var(--spark-text))" }}
          >
            “{existingComment}”
          </p>
        ) : null}
        {existingAt ? (
          <p
            className="mono text-xs mt-2"
            style={{ color: "var(--recap-faint, #6b7479)" }}
          >
            {new Date(existingAt).toLocaleString()}
          </p>
        ) : null}

        {renderResolutionReply()}

        {showOpsResolver && (!isResolved || editingResolution) ? (
          <div
            className="mt-3 pt-3 space-y-2.5"
            style={{ borderTop: "1px solid var(--spark-border)" }}
            data-testid="recap-ops-resolve-box"
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Close the loop — clients see your resolution note right on this
              recap:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {OPS_RESOLUTION_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={resolving}
                  onClick={() => setResolutionDraft(preset)}
                  className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition hover:opacity-85"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  {preset}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={resolutionDraft}
                onChange={(e) => setResolutionDraft(e.target.value)}
                maxLength={500}
                placeholder="e.g. Coached BA & updated store kit"
                className="flex-1 min-w-[200px] rounded-lg px-3 py-1.5 text-xs"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              />
              <button
                type="button"
                disabled={resolving}
                onClick={() => {
                  onResolve?.(
                    resolutionDraft.trim() || OPS_RESOLUTION_PRESETS[0],
                    false,
                  );
                  setEditingResolution(false);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                }}
              >
                {resolving ? "Saving…" : "Resolve feedback"}
              </button>
              {editingResolution ? (
                <button
                  type="button"
                  disabled={resolving}
                  onClick={() => setEditingResolution(false)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                  style={{
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  Cancel
                </button>
              ) : null}
            </div>
          </div>
        ) : showOpsResolver && isResolved ? (
          <div className="flex items-center gap-3 mt-2.5">
            <button
              type="button"
              disabled={resolving}
              onClick={() => {
                setResolutionDraft(cleanResolutionNote);
                setEditingResolution(true);
              }}
              className="text-xs font-medium underline underline-offset-2 cursor-pointer"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Update resolution note
            </button>
            <button
              type="button"
              disabled={resolving}
              onClick={() => onResolve?.("", true)}
              className="text-xs font-medium underline underline-offset-2 cursor-pointer"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Reopen
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  if (!approved) {
    return (
      <div className="spark-card p-5" data-testid="recap-awaiting-approval">
        <p
          className="mono text-xs"
          style={{
            color: "var(--spark-orange, #ef5a2a)",
          }}
        >
          Awaiting Ignite approval
        </p>
        <p className="mt-2 text-sm" style={{ color: "var(--recap-muted, #5b6469)" }}>
          This recap is still a draft. The brand can’t see it until it’s
          approved.
        </p>
        {onApprove ? (
          <button
            type="button"
            disabled={approving}
            onClick={onApprove}
            className="mt-3 px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50"
            style={{
              background: "var(--spark-lime, #f2f3ee)",
              color: "var(--spark-on-accent)",
            }}
          >
            {approving ? "Approving…" : "Approve recap"}
          </button>
        ) : null}
      </div>
    );
  }

  const openFeedback = (prefill: string) => {
    setComment(prefill);
    setLocalError(null);
    setManualFeedbackKey(serverKey);
  };

  const closeFeedback = () => {
    setManualFeedbackKey(null);
    setLocalError(null);
  };

  const handleSendFeedback = () => {
    const trimmed = comment.trim();
    if (!trimmed) {
      setLocalError("Please add a comment before sending.");
      return;
    }
    setLocalError(null);
    onSubmit("has_feedback", trimmed);
  };

  if (isFeedbackOpen) {
    return (
      <div className="spark-card p-5" data-testid="recap-feedback-composer">
        <p
          className="m-0 text-sm font-semibold"
          style={{ color: "var(--recap-text, var(--spark-text))" }}
        >
          Your feedback
        </p>
        <p
          className="mt-1 text-sm"
          style={{ color: "var(--recap-text, var(--spark-text))" }}
        >
          What looks off, or what feedback can we share with our team?
        </p>
        <p className="mt-1 text-xs" style={{ color: "var(--recap-muted, #5b6469)" }}>
          Your comment is automatically sent straight to the Ignite ops team.
        </p>
        <textarea
          ref={textareaRef}
          value={comment}
          onChange={(e) => {
            setComment(e.target.value);
            if (localError) setLocalError(null);
          }}
          placeholder="Leave a comment — this automatically sends straight to the Ignite team…"
          rows={3}
          maxLength={2000}
          className="w-full mt-3 rounded-xl px-3 py-2 text-sm"
          style={{
            background: "var(--recap-bg, var(--spark-bg))",
            border: "1px solid var(--spark-border, #24292b)",
            color: "var(--recap-text, var(--spark-text))",
          }}
        />
        {localError ? (
          <p
            className="mt-2 text-xs font-medium"
            style={{ color: "var(--spark-orange, #ef5a2a)" }}
          >
            {localError}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2 mt-3">
          <button
            type="button"
            disabled={busy}
            onClick={handleSendFeedback}
            className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
            style={{
              background: "var(--recap-brand, var(--spark-lime))",
              color: "var(--recap-brand-ink, var(--spark-on-accent))",
            }}
          >
            {busy ? "Sending…" : "Send feedback"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={closeFeedback}
            className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
            style={{
              background: "transparent",
              border: "1px solid var(--spark-border, #24292b)",
              color: "var(--recap-text, var(--spark-text))",
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (existingStatus === "has_feedback" || existingStatus === "need_more_photos") {
    const isFeedback = existingStatus === "has_feedback";
    return (
      <div
        className="spark-card p-5"
        data-testid="recap-client-feedback"
        style={{
          borderColor:
            "color-mix(in srgb, var(--recap-brand, #f2f3ee) 40%, transparent)",
        }}
      >
        <p
          className="m-0 text-sm font-semibold"
          style={{ color: "var(--recap-text, var(--spark-text))" }}
        >
          Your feedback
        </p>
        <p className="mt-1 text-sm" style={{ color: "var(--recap-muted, #5b6469)" }}>
          {isFeedback
            ? "Feedback sent to the Ignite team."
            : "You asked for more photos. We sent this to the ambassador."}
        </p>
        {existingComment ? (
          <p
            className="mt-2 text-sm rounded-xl px-3 py-2"
            style={{
              background: "var(--recap-bg, var(--spark-bg))",
              border: "1px solid var(--spark-border, #e1e5e6)",
              color: "var(--recap-text, var(--spark-text))",
            }}
          >
            “{existingComment}”
          </p>
        ) : null}
        {existingAt ? (
          <p
            className="mono text-xs mt-2"
            style={{ color: "var(--recap-faint, #6b7479)" }}
          >
            {new Date(existingAt).toLocaleString()}
          </p>
        ) : null}
        {renderResolutionReply()}
        <button
          type="button"
          disabled={busy}
          onClick={() => openFeedback(isFeedback ? (existingComment ?? "") : "")}
          className="mt-3 text-xs font-semibold underline underline-offset-2 cursor-pointer disabled:opacity-50"
          style={{ color: "var(--recap-muted, #5b6469)" }}
        >
          {isFeedback ? "Add or update comment" : "Leave feedback"}
        </button>
      </div>
    );
  }

  return (
    <div className="spark-card p-5" data-testid="recap-client-feedback">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          className="m-0 text-sm"
          style={{ color: "var(--recap-text, var(--spark-text))" }}
        >
          Something look off? Tell the Ignite team.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => openFeedback("")}
          className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
          style={{
            background: "transparent",
            border: "1px solid var(--spark-border, #24292b)",
            color: "var(--recap-text, var(--spark-text))",
          }}
        >
          Leave feedback
        </button>
      </div>
      {renderResolutionReply()}
    </div>
  );
}

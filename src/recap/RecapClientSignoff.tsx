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
  feedbackTrigger = 0,
  readOnly = false,
}: {
  existingStatus?: SignoffStatus | string | null;
  existingComment?: string | null;
  existingAt?: string | null;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
  busy?: boolean;
  onSubmit: (status: "looks_good" | "has_feedback", comment: string) => void;
  /** Admin/Ops mode: allow resolving or reopening client feedback right on the recap. */
  canResolve?: boolean;
  resolving?: boolean;
  onResolve?: (note: string, reopen?: boolean) => void;
  /**
   * Client sign-off is feedback on an approved recap — it never approves.
   * Brand logins can't load unapproved recaps, so an unapproved one here is
   * an Ignite admin in Client view: offer the real approve instead.
   */
  approved?: boolean;
  onApprove?: () => void;
  approving?: boolean;
  initialMode?: "default" | "feedback";
  /** Increment from a parent control (e.g. floating dock or email link) to open the feedback box. */
  feedbackTrigger?: number;
  /** Admin readout mode: display saved client sign-off/feedback without interactive inputs. */
  readOnly?: boolean;
}) {
  const serverKey = `${existingStatus ?? ""}|${existingComment ?? ""}|${existingAt ?? ""}`;
  const [comment, setComment] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [manualFeedbackKey, setManualFeedbackKey] = useState<string | null>(
    initialMode === "feedback" ? serverKey : null,
  );
  const [dismissedTrigger, setDismissedTrigger] = useState(0);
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
          background: "var(--spark-ok-bg, #ebf3e1)",
          border: "1px solid var(--spark-ok-border, rgba(43, 76, 8, 0.24))",
          color: "var(--spark-ok-ink, #2b4c08)",
        }}
      >
        <p className="font-semibold m-0">Resolved · {summary}</p>
        {resolvedBy || resolvedAt ? (
          <p className="mono text-[10px] mt-1 m-0 opacity-80">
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
  const triggerOpen = feedbackTrigger > 0 && feedbackTrigger > dismissedTrigger;
  const isFeedbackOpen =
    !readOnly && approved && (manualFeedbackKey === serverKey || triggerOpen);

  useEffect(() => {
    if (isFeedbackOpen) {
      textareaRef.current?.focus();
    }
  }, [isFeedbackOpen]);

  if (readOnly) {
    if (!done) return null;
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
              : "var(--spark-ok-border, rgba(43, 76, 8, 0.28))",
        }}
      >
        <p
          className="mono text-[10px]"
          style={{
            letterSpacing: "0.18em",
            color:
              existingStatus === "has_feedback" && !isResolved
                ? "var(--spark-orange, #ef5a2a)"
                : "var(--spark-ok-ink, #2b4c08)",
          }}
        >
          CLIENT FEEDBACK
        </p>
        {existingStatus === "looks_good" ? (
          <div
            className="mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
            style={{
              background: "var(--spark-ok-bg, #ebf3e1)",
              border: "1px solid var(--spark-ok-border, rgba(43, 76, 8, 0.28))",
              color: "var(--spark-ok-ink, #2b4c08)",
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
            className="mono text-[10px] mt-2"
            style={{ color: "var(--recap-faint, #7a7f70)" }}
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
                  className="px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer transition hover:opacity-85"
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
          className="mono text-[10px]"
          style={{
            letterSpacing: "0.18em",
            color: "var(--spark-orange, #ef5a2a)",
          }}
        >
          AWAITING IGNITE APPROVAL
        </p>
        <p className="mt-2 text-sm" style={{ color: "var(--recap-muted, #5c6154)" }}>
          This recap is still a draft. The brand can’t see it, and client
          sign-off opens once it’s approved.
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

  const openFeedback = (prefill = "") => {
    setComment(prefill);
    setLocalError(null);
    setManualFeedbackKey(serverKey);
  };

  const closeFeedback = () => {
    setManualFeedbackKey(null);
    if (feedbackTrigger > 0) setDismissedTrigger(feedbackTrigger);
    setLocalError(null);
  };

  const handleSendFeedback = () => {
    const trimmed = comment.trim();
    if (!trimmed) {
      setLocalError("Please add a comment before sending.");
      return;
    }
    setLocalError(null);
    if (feedbackTrigger > 0) setDismissedTrigger(feedbackTrigger);
    onSubmit("has_feedback", trimmed);
  };

  if (isFeedbackOpen) {
    return (
      <div className="spark-card p-5" data-testid="recap-feedback-composer">
        <p
          className="mono text-[10px]"
          style={{
            letterSpacing: "0.18em",
            color: "var(--recap-brand, var(--spark-lime))",
          }}
        >
          YOUR FEEDBACK
        </p>
        <p
          className="mt-2 text-sm font-medium"
          style={{ color: "var(--recap-text, var(--spark-text))" }}
        >
          What looks off, or what feedback can we share with our team?
        </p>
        <p className="mt-1 text-xs" style={{ color: "var(--recap-muted, #5c6154)" }}>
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
            border: "1px solid var(--spark-border, #1f2418)",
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
              color: "var(--recap-brand-ink, #0a0d09)",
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
              border: "1px solid var(--spark-border, #1f2418)",
              color: "var(--recap-text, var(--spark-text))",
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (done) {
    const isGreat = existingStatus === "looks_good";
    const isFeedback = existingStatus === "has_feedback";
    const isLegacyPhotos = existingStatus === "need_more_photos";
    return (
      <div
        className="spark-card p-5"
        style={{
          borderColor: isGreat
            ? "var(--spark-ok-border, rgba(43, 76, 8, 0.28))"
            : "color-mix(in srgb, var(--recap-brand, #f2f3ee) 40%, transparent)",
        }}
      >
        <p
          className="mono text-[10px]"
          style={{
            letterSpacing: "0.18em",
            color: isGreat
              ? "var(--spark-ok-ink, #2b4c08)"
              : "var(--recap-brand, var(--spark-lime))",
          }}
        >
          {isFeedback ? "YOUR FEEDBACK" : "YOUR SIGN-OFF"}
        </p>
        {isGreat ? (
          <div
            className="mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
            style={{
              background: "var(--spark-ok-bg, #ebf3e1)",
              border: "1px solid var(--spark-ok-border, rgba(43, 76, 8, 0.28))",
              color: "var(--spark-ok-ink, #2b4c08)",
            }}
          >
            <Check size={13} strokeWidth={2.25} aria-hidden="true" />
            <span>This is great</span>
          </div>
        ) : (
          <p className="mt-2 text-sm font-semibold">
            {isFeedback
              ? "Feedback sent to the Ignite team"
              : "Need more photos"}
          </p>
        )}
        <p className="mt-1 text-sm" style={{ color: "var(--recap-muted, #5c6154)" }}>
          {isGreat
            ? "Thanks — we let the Ignite team know everything looks good."
            : isFeedback
              ? "Your comments were automatically sent to our team."
              : "We sent this to the ambassador."}
        </p>
        {existingComment ? (
          <p
            className="mt-2 text-sm rounded-xl px-3 py-2"
            style={{
              background: "var(--recap-bg, var(--spark-bg))",
              border: "1px solid var(--spark-border, #e2e4d8)",
              color: "var(--recap-text, var(--spark-text))",
            }}
          >
            “{existingComment}”
          </p>
        ) : null}
        {existingAt ? (
          <p
            className="mono text-[10px] mt-2"
            style={{ color: "var(--recap-faint, #7a7f70)" }}
          >
            {new Date(existingAt).toLocaleString()}
          </p>
        ) : null}
        {renderResolutionReply()}
        <div className="flex flex-wrap items-center gap-3 mt-3">
          {isGreat ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => openFeedback("")}
              className="text-xs font-semibold underline underline-offset-2 cursor-pointer disabled:opacity-50"
              style={{ color: "var(--recap-muted, #5c6154)" }}
            >
              Have feedback or spot something off? Leave a comment
            </button>
          ) : null}
          {isFeedback ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => openFeedback(existingComment ?? "")}
                className="text-xs font-semibold underline underline-offset-2 cursor-pointer disabled:opacity-50"
                style={{ color: "var(--recap-muted, #5c6154)" }}
              >
                Add or update comment
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onSubmit("looks_good", "")}
                className="text-xs font-semibold underline underline-offset-2 cursor-pointer disabled:opacity-50"
                style={{ color: "var(--spark-ok-ink, var(--recap-brand, #2b4c08))" }}
              >
                Mark “This is great”
              </button>
            </>
          ) : null}
          {isLegacyPhotos ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => openFeedback("")}
              className="text-xs font-semibold underline underline-offset-2 cursor-pointer disabled:opacity-50"
              style={{ color: "var(--recap-muted, #5c6154)" }}
            >
              Leave feedback
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="spark-card p-5">
      <p
        className="mono text-[10px]"
        style={{
          letterSpacing: "0.18em",
          color: "var(--recap-brand, var(--spark-lime))",
        }}
      >
        YOUR SIGN-OFF
      </p>
      <p
        className="mt-2 text-sm font-medium"
        style={{ color: "var(--recap-text, var(--spark-text))" }}
      >
        How does this recap look?
      </p>
      <p className="mt-1 text-xs" style={{ color: "var(--recap-muted, #5c6154)" }}>
        Tap “This is great” if everything looks right, or leave a comment and it
        automatically sends to our team.
      </p>
      <div className="flex flex-wrap gap-2 mt-3.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => onSubmit("looks_good", "")}
          className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
          style={{
            background: "var(--recap-brand, var(--spark-lime))",
            color: "var(--recap-brand-ink, #0a0d09)",
          }}
        >
          {busy ? "Saving…" : "This is great"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => openFeedback("")}
          className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
          style={{
            background: "transparent",
            border: "1px solid var(--spark-border, #1f2418)",
            color: "var(--recap-text, var(--spark-text))",
          }}
        >
          Leave feedback
        </button>
      </div>
    </div>
  );
}

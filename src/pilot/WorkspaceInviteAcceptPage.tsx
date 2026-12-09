import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation } from "react-relay/hooks";
import { ArrowRight, CheckCircle2, KeyRound, ShieldCheck } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { AcceptWorkspaceInvitationMutation } from "@/api/mutations/AcceptWorkspaceInvitationMutation";
import type { AcceptWorkspaceInvitationMutation as AcceptWorkspaceInvitationMutationType } from "@/api/mutations/__generated__/AcceptWorkspaceInvitationMutation.graphql";

export const WorkspaceInviteAcceptPage: React.FC = () => {
  const { token = "" } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const showAlert = useAlertStore((s) => s.showAlert);
  const { isAuthenticated, user, setWorkspaceMembership } = useAuthStore();
  const [commitAccept, accepting] =
    useMutation<AcceptWorkspaceInvitationMutationType>(
      AcceptWorkspaceInvitationMutation,
    );

  const [acceptedMembershipUuid, setAcceptedMembershipUuid] = useState<
    string | null
  >(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const cleanToken = token.trim();
  const loginReturnUrl = `/login?next=${encodeURIComponent(`/workspace-invite/${cleanToken}`)}`;

  const handleAccept = () => {
    if (!cleanToken || accepting) return;
    setErrorMessage(null);
    commitAccept({
      variables: { token: cleanToken },
      onCompleted: (res, errors) => {
        const out = res?.acceptWorkspaceInvitation;
        if (errors?.length || !out?.ok) {
          const msg =
            out?.error ||
            errors?.[0]?.message ||
            "Could not accept this workspace invitation.";
          setErrorMessage(msg);
          showAlert(msg, "error");
          return;
        }
        const membershipUuid = out.targetUuid ?? null;
        if (membershipUuid) {
          setWorkspaceMembership(membershipUuid);
        }
        setAcceptedMembershipUuid(membershipUuid ?? "accepted");
        showAlert("Workspace invitation accepted.", "success");
      },
      onError: (err) => {
        const msg =
          err.message || "Could not accept this workspace invitation.";
        setErrorMessage(msg);
        showAlert(msg, "error");
      },
    });
  };

  return (
    <div
      className="min-h-[100dvh] flex items-center justify-center p-4 sm:p-8"
      style={{ background: "var(--spark-bg, #0A0B0D)", color: "var(--spark-text)" }}
    >
      <div className="spark-card w-full max-w-lg p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-3">
          <span
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl shrink-0"
            style={{
              background: "rgba(var(--spark-accent-rgb), 0.14)",
              border: "1px solid rgba(var(--spark-accent-rgb), 0.35)",
              color: "var(--spark-lime)",
            }}
            aria-hidden="true"
          >
            {acceptedMembershipUuid ? (
              <CheckCircle2 size={20} strokeWidth={1.9} />
            ) : (
              <ShieldCheck size={20} strokeWidth={1.9} />
            )}
          </span>
          <div>
            <p
              className="mono text-[10px] uppercase m-0"
              style={{
                letterSpacing: "0.14em",
                color: "var(--spark-text-meta)",
              }}
            >
              Spark Workspace Invitation
            </p>
            <h1 className="display text-xl sm:text-2xl font-bold m-0 mt-0.5">
              {acceptedMembershipUuid
                ? "You're in the workspace"
                : "Accept workspace access"}
            </h1>
          </div>
        </div>

        {!cleanToken ? (
          <div className="space-y-3">
            <p
              className="text-sm m-0"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              This workspace invitation link is missing a valid token. Ask your
              brand admin to send a fresh invite link.
            </p>
            <Link to="/login" className="spark-btn-ghost inline-flex items-center gap-1.5">
              <span>Back to sign in</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        ) : acceptedMembershipUuid ? (
          <div className="space-y-4">
            <div
              role="status"
              className="rounded-xl p-4 text-sm space-y-1"
              style={{
                background: "var(--spark-ok-bg)",
                color: "var(--spark-ok-ink)",
                border: "1px solid var(--spark-ok-border)",
              }}
            >
              <p className="font-semibold m-0">
                Your workspace membership is now active.
              </p>
              <p className="text-xs m-0 opacity-85">
                You can now view programs, assigned field work, and workspace
                reports granted to your role.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate("/workspace")}
                className="spark-btn-primary inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Open Brand Workspace</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => navigate("/dashboard")}
                className="spark-btn-ghost cursor-pointer"
              >
                Go to Dashboard
              </button>
            </div>
          </div>
        ) : !isAuthenticated ? (
          <div className="space-y-4">
            <p
              className="text-sm m-0 leading-relaxed"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Sign in with the email address that received this invitation to
              join the brand or agency workspace.
            </p>
            <div
              className="rounded-xl p-3 text-xs mono"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-meta)",
              }}
            >
              Invite token: {cleanToken.slice(0, 12)}…
            </div>
            <Link
              to={loginReturnUrl}
              className="spark-btn-primary inline-flex items-center gap-2 no-underline"
            >
              <KeyRound size={14} aria-hidden="true" />
              <span>Sign in to accept invitation</span>
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            <p
              className="text-sm m-0 leading-relaxed"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              You are signed in as{" "}
              <strong style={{ color: "var(--spark-text)" }}>
                {user?.email || "your Spark account"}
              </strong>
              . Confirm below to activate your brand or agency workspace
              membership.
            </p>

            {errorMessage ? (
              <div
                role="alert"
                className="rounded-xl p-3 text-xs font-medium"
                style={{
                  background: "rgba(239, 90, 42, 0.14)",
                  border: "1px solid rgba(239, 90, 42, 0.4)",
                  color: "var(--spark-orange)",
                }}
              >
                {errorMessage}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={accepting}
                onClick={handleAccept}
                className="spark-btn-primary inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <CheckCircle2 size={15} strokeWidth={2} aria-hidden="true" />
                <span>
                  {accepting ? "Activating membership…" : "Accept Workspace Invitation"}
                </span>
              </button>
              <Link to="/dashboard" className="spark-btn-ghost no-underline">
                Cancel
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default WorkspaceInviteAcceptPage;

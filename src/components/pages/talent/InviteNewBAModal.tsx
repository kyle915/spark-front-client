import { useState } from "react";
import { useMutation } from "react-relay/hooks";
import { CreateAmbassadorInvitationMutation } from "@/api/mutations/CreateAmbassadorInvitationMutation";
import type { CreateAmbassadorInvitationMutation as CreateAmbassadorInvitationMutationType } from "@api/mutations/__generated__/CreateAmbassadorInvitationMutation.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { AMBASSADOR_SIGN_IN_ENABLED } from "@/shared/ambassadorAppTools";
import SparkOverlay from "@/shared/SparkOverlay";
import { addAmbassador, addToBrandRoster, isEmail } from "./addAmbassador";

/**
 * Email-invite a new Brand Ambassador to the current tenant.
 *
 * This is the "+ Invite BA" modal triggered from the Talent page
 * header (the one Nevena flagged after Yvette went missing — there
 * was no UI path to add a new BA to the roster). Backend sends a
 * magic-link activation email; once the BA accepts, they show up
 * as an active row on /talent.
 *
 * Why a separate component from the existing InviteBAModal:
 *   - That one invites an EXISTING BA to a specific shift (creates
 *     an AmbassadorEvent row).
 *   - This one creates a FRESH ambassador invitation (creates an
 *     AmbassadorInvitation row + sends email).
 * Same words, very different mutations — easier to keep distinct.
 *
 * While ambassador sign-in is off nobody can accept an invitation, so the
 * same window asks for a name too and adds the person directly.
 */

type Props = {
  onClose: () => void;
  onInvited?: (email: string) => void;
};

export default function InviteNewBAModal({ onClose, onInvited }: Props) {
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [adding, setAdding] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const [commit, isSending] =
    useMutation<CreateAmbassadorInvitationMutationType>(
      CreateAmbassadorInvitationMutation,
    );

  // Cheap RFC-ish email check — the backend re-validates so we just
  // want to spare a round-trip on obvious typos.
  const emailValid = isEmail(email);
  const nameValid = AMBASSADOR_SIGN_IN_ENABLED || name.trim().length > 0;
  const canSubmit = emailValid && nameValid;
  const isInviting = isSending || adding;

  const add = async () => {
    setSubmitAttempted(true);
    if (!canSubmit || adding) return;
    const who = name.trim();
    setAdding(true);
    try {
      const added = await addAmbassador({ name: who, email, tenantId });
      if (added.status === "failed") throw new Error(added.message);
      if (added.status === "exists") {
        const link = await addToBrandRoster(email, tenantId);
        if (!link.ok) throw new Error(link.message);
        showAlert(link.message, "success");
      } else if (added.rosterProblem) {
        showAlert(
          `${who} was added, but isn't on this brand's roster yet: ${added.rosterProblem}`,
          "warning",
        );
      } else {
        showAlert(`${who} added.`, "success");
      }
      onInvited?.(email.trim());
      onClose();
    } catch (e) {
      showAlert((e as Error).message || "Couldn't add this ambassador.", "error");
    } finally {
      setAdding(false);
    }
  };

  const invite = () => {
    setSubmitAttempted(true);
    const trimmed = email.trim();
    if (!emailValid) return;
    commit({
      variables: {
        input: {
          email: trimmed,
          tenantId: tenantId ?? null,
        },
      },
      onCompleted: (resp) => {
        const r = resp.createAmbassadorInvitation;
        if (r?.success) {
          showAlert(
            r.message || `Invitation emailed to ${trimmed}.`,
            "success",
          );
          onInvited?.(trimmed);
          onClose();
        } else {
          showAlert(
            r?.message || "Couldn't send invitation.",
            "error",
          );
        }
      },
      onError: (err) => {
        showAlert(err.message || "Couldn't send invitation.", "error");
      },
    });
  };

  const submit = () => {
    if (AMBASSADOR_SIGN_IN_ENABLED) invite();
    else void add();
  };

  return (
    <SparkOverlay
      onClose={onClose}
      saving={isInviting}
      size="md"
      label={
        AMBASSADOR_SIGN_IN_ENABLED
          ? "Invite a Brand Ambassador"
          : "Add an ambassador"
      }
    >
      <div className="overflow-hidden">
        <div
          className="p-5"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <p
            className="mono text-xs mb-1"
            style={{
              letterSpacing: "0.18em",
              color: "var(--spark-text-meta)",
            }}
          >
            {AMBASSADOR_SIGN_IN_ENABLED
              ? "INVITE A BRAND AMBASSADOR"
              : "New ambassador"}
          </p>
          <h2 className="display text-xl font-bold">
            Add a new BA to the roster.
          </h2>
          <p
            className="text-[12px] mt-1.5"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {AMBASSADOR_SIGN_IN_ENABLED
              ? "We’ll email a magic-link sign-up. They finish account setup themselves (name, password, address)."
              : "Ambassadors don’t sign in to Spark. They check in and send recaps with the link for their event."}
          </p>
        </div>

        <div className="p-5 space-y-3">
          {AMBASSADOR_SIGN_IN_ENABLED ? null : (
            <div>
              <label
                htmlFor="add-ambassador-name"
                className="label-mini block mb-1.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Name
              </label>
              <input
                id="add-ambassador-name"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="First and last name"
                className="w-full rounded-xl text-sm"
                style={{
                  padding: "0.65rem 0.9rem",
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                  outline: "none",
                }}
              />
            </div>
          )}
          <div>
            <label
              className="label-mini block mb-1.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Email
            </label>
            <input
              autoFocus={AMBASSADOR_SIGN_IN_ENABLED}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && canSubmit && !isInviting) submit();
              }}
              placeholder="ba@example.com"
              className="w-full rounded-xl text-sm"
              style={{
                padding: "0.65rem 0.9rem",
                background: "var(--spark-bg)",
                border: `1px solid ${
                  submitAttempted && !emailValid
                    ? "var(--spark-orange, #ef5a2a)"
                    : "var(--spark-border)"
                }`,
                color: "var(--spark-text)",
                outline: "none",
              }}
            />
            {submitAttempted && !emailValid && (
              <p
                className="text-xs mt-1.5"
                style={{ color: "var(--spark-orange, #ef5a2a)" }}
              >
                Enter a valid email address.
              </p>
            )}
          </div>
        </div>

        <div
          className="p-4 flex items-center justify-end gap-2"
          style={{ borderTop: "1px solid var(--spark-border)" }}
        >
          <button
            onClick={onClose}
            disabled={isInviting}
            className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50"
            style={{
              background: "transparent",
              color: "var(--spark-text)",
              border: "1px solid var(--spark-border)",
            }}
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={isInviting || !canSubmit}
            className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-40"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
              boxShadow:
                canSubmit && !isInviting
                  ? "0 0 16px rgba(var(--spark-accent-rgb),0.35)"
                  : "none",
            }}
          >
            {AMBASSADOR_SIGN_IN_ENABLED
              ? isInviting
                ? "Sending…"
                : "Send invite"
              : isInviting
                ? "Adding…"
                : "Add ambassador"}
          </button>
        </div>
      </div>
    </SparkOverlay>
  );
}

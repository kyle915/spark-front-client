import { postGql } from "@/api/httpClient";
import { tenantKey } from "@/components/pages/staffing/staffingBoardScope";

/**
 * Adds an ambassador straight to Spark, ready to book, and puts them on the
 * chosen brand's roster. Used while ambassador sign-in is off: an invitation
 * would wait for the person to sign in and finish it themselves.
 */

export type AddAmbassadorInput = {
  name: string;
  email: string;
  /** The brand whose roster they join, as a Relay id or a bare number. */
  tenantId: string | null | undefined;
};

export type AddAmbassadorResult =
  /** New in Spark. `rosterProblem` is set when the brand link did not save. */
  | { status: "added"; rosterProblem: string | null }
  /** The email already has a Spark account; nothing was changed. */
  | { status: "exists" }
  | { status: "failed"; message: string };

type Reply = { success?: boolean | null; message?: string | null } | null;

export const isEmail = (value: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

/**
 * What to tell staff after adding an email that already had a login. The
 * server's own words come first: a client or admin gets a sign-in email.
 */
export const alreadyInSparkMessage = (
  serverMessage: string | null | undefined,
  tenantId: string | null | undefined,
): string =>
  `${serverMessage || "They were already in Spark."} ${
    tenantKey(tenantId)
      ? "They are on this brand now, and their role stays the same."
      : "Their role stays the same."
  }`;

/** Puts someone who is already an ambassador on a brand's roster. */
export async function addToBrandRoster(
  email: string,
  tenantId: string | null | undefined,
): Promise<{ ok: boolean; message: string }> {
  const brand = tenantKey(tenantId);
  if (!brand) {
    return {
      ok: false,
      message: "That email is already in Spark. Choose a brand first to add them to its roster.",
    };
  }
  const data = await postGql<{
    createAmbassadorInvitation?:
      | (NonNullable<Reply> & { invitation?: { id: string } | null })
      | null;
  }>(
    `mutation AddAmbassadorToRoster($input: CreateAmbassadorInvitationInput!) {
       createAmbassadorInvitation(input: $input) {
         success
         message
         invitation { id }
       }
     }`,
    { input: { email: email.trim().toLowerCase(), tenantId: brand } },
  );
  const r = data?.createAmbassadorInvitation;
  // An invitation in the reply means no ambassador matched this email, so
  // nobody joined the roster.
  if (r?.success && !r.invitation) {
    return { ok: true, message: r.message || "Added to this brand's roster." };
  }
  return {
    ok: false,
    message:
      (!r?.success && r?.message) || "Couldn't add them to this brand's roster.",
  };
}

export async function addAmbassador({
  name,
  email,
  tenantId,
}: AddAmbassadorInput): Promise<AddAmbassadorResult> {
  const [firstName, ...rest] = name.trim().split(/\s+/);
  const data = await postGql<{ createAmbassadorWithUser?: Reply }>(
    `mutation AddAmbassador($input: CreateAmbassadorWithUserInput!) {
       createAmbassadorWithUser(input: $input) { success message }
     }`,
    {
      input: {
        firstName,
        lastName: rest.join(" ") || null,
        email: email.trim().toLowerCase(),
        isActive: true,
      },
    },
  );
  const r = data?.createAmbassadorWithUser;
  if (!r?.success) {
    const message = r?.message || "Couldn't add this ambassador.";
    return /already exists/i.test(message)
      ? { status: "exists" }
      : { status: "failed", message };
  }
  if (!tenantKey(tenantId)) return { status: "added", rosterProblem: null };
  try {
    const link = await addToBrandRoster(email, tenantId);
    return { status: "added", rosterProblem: link.ok ? null : link.message };
  } catch (e) {
    return { status: "added", rosterProblem: (e as Error).message };
  }
}

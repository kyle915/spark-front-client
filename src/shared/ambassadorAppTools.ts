/**
 * Chat with ambassadors, announcements to ambassadors, and the "BA activation"
 * list only ever reached people through the phone app, which was retired on
 * December 21, 2026. They stay hidden so nobody sends a message that never
 * arrives. The code and the saved history are untouched: turn this back on
 * once there is another way to deliver.
 */
export const AMBASSADOR_APP_TOOLS_ENABLED: boolean = false;

/**
 * Whether people who are only ambassadors can sign in to Spark. They do all of
 * their work through no-login event links, so the site stops offering them
 * sign-in links and passwords. Matches the server setting of the same name:
 * change both together.
 */
export const AMBASSADOR_SIGN_IN_ENABLED: boolean = false;

/**
 * Whether to offer a sign-in link or a password for a login with this role.
 * `stillSignsIn` is for an ambassador with another reason to sign in; see
 * `useAmbassadorsWhoSignIn`.
 */
export const canOfferSignIn = (
  role: string | null | undefined,
  stillSignsIn = false,
): boolean =>
  AMBASSADOR_SIGN_IN_ENABLED || stillSignsIn || !/ambassador/i.test(role ?? "");

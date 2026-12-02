export type EmailPref = {
  category: string;
  label: string;
  description: string;
  emailEnabled: boolean;
};

export type EmailPrefAudience = "client" | "staff";

export const emailPrefsAudience = (isClient: boolean): EmailPrefAudience =>
  isClient ? "client" : "staff";

export const emailPrefsAlwaysSentNote = (isClient: boolean): string =>
  isClient
    ? "Sign-in, password, and invitation emails are always sent."
    : "Sign-in, password, invitation, and shift emails are always sent.";

/** Apply one saved choice to the list without touching the others. */
export const applyEmailPref = (
  prefs: ReadonlyArray<EmailPref>,
  category: string,
  emailEnabled: boolean,
): EmailPref[] =>
  prefs.map((p) => (p.category === category ? { ...p, emailEnabled } : p));

export const emailPrefsSummary = (prefs: ReadonlyArray<EmailPref>): string => {
  const off = prefs.filter((p) => !p.emailEnabled).length;
  if (prefs.length === 0) return "";
  if (off === 0) return "You're getting every email.";
  if (off === prefs.length) return "All optional emails are off.";
  return `${off} of ${prefs.length} turned off.`;
};

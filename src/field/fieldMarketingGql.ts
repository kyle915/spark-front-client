import { postGql as sharedPostGql } from "@/api/httpClient";

/** Authed GraphQL POST for the field marketing (Plans) screens. */
export async function postGql<T>(
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  return sharedPostGql<T>(query, variables, { mapError: planErrorMessage });
}

/** Plain-English Plans error. Plan validation messages already are; the rest get named. */
export function planErrorMessage(raw: string | null | undefined): string {
  const message = (raw ?? "").trim();
  if (!message) return "Spark couldn't save that. Try again.";
  if (message === "network") {
    return "Couldn't reach Spark. Check your connection and try again.";
  }
  if (/authentication required|signature has expired|invalid token|token (has )?expired/i.test(message)) {
    return "Your sign-in expired. Sign out, sign back in, and try again.";
  }
  if (/not a member of this tenant|returned more than one tenanteduser/i.test(message)) {
    return "Your login isn't linked to this brand correctly. Ask Ignite to check your access.";
  }
  if (/^Field marketing is for the brand team/i.test(message)) {
    return "This login is a brand ambassador account, so it can't add plans. Ask Ignite for a brand client login.";
  }
  return message;
}

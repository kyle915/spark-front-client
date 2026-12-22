import { isWalkupPlaceholderEmail, walkupPhoneFromEmail } from "./clientSafeBaName";

/** "(312) 771-9621" from any 10- or 11-digit US number; as typed otherwise. */
export function formatPhone(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (ten.length !== 10) return (raw ?? "").trim();
  return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
}

/** A real, contactable email — never the walk-up placeholder. */
export function displayEmail(email: string | null | undefined): string {
  const e = (email ?? "").trim();
  return e && !isWalkupPlaceholderEmail(e) ? e : "";
}

/** The person's phone, from the profile or the walk-up placeholder. */
export function displayPhone(
  phone: string | null | undefined,
  email?: string | null,
): string {
  return formatPhone(phone) || walkupPhoneFromEmail(email);
}

/** One line to reach someone: their real email, else their phone. */
export function displayContact(
  email: string | null | undefined,
  phone?: string | null,
): string {
  return displayEmail(email) || displayPhone(phone, email);
}

const ROMAN = /^(II|III|IV)$/;

function caseWord(word: string): string {
  // "JT" and "DJ" are initials, "II" is a suffix: leave both as typed.
  if (ROMAN.test(word) || (/^[A-Z]{2}$/.test(word) && !/[AEIOUY]|JR|SR/.test(word))) {
    return word;
  }
  return word
    .toLowerCase()
    .replace(/(^|[-'’.])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase())
    .replace(/^Mc(\p{L})/u, (_, ch: string) => `Mc${ch.toUpperCase()}`);
}

/**
 * A person's name for the screen. A name typed in ALL CAPS reads in normal
 * case, and a walk-up placeholder reads as the phone number behind it. The
 * stored value is not touched.
 */
export function displayPersonName(raw: string | null | undefined): string {
  const name = (raw ?? "").trim();
  if (isWalkupPlaceholderEmail(name)) return walkupPhoneFromEmail(name) || "Walk-up";
  if (name.includes("@") || !/\p{Lu}{2}/u.test(name) || /\p{Ll}/u.test(name)) return name;
  return name.split(/\s+/).map(caseWord).join(" ");
}

/** "spark-admin" / "SPARK ADMIN" → "Spark admin". */
export function roleLabel(role: string | null | undefined): string {
  const words = (role ?? "").trim().replace(/[-_\s]+/g, " ").toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}

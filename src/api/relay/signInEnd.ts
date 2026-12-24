/**
 * When a sign-in token ends, read from the token itself.
 *
 * The server treats a request with an ended token as one from nobody. Most
 * answers then say "Authentication required." and are asked again after a
 * renewal, but some say "You do not have permission", which reads like a real
 * refusal and left parts of the page on "did not load". So an ended sign-in is
 * renewed before anything is asked with it.
 */

/** Renewed this long before the end, so it cannot run out on the way. */
const EARLY_MS = 60_000;

interface TokenTimes {
  endsAt: number;
  lastsMs: number;
}

/** The server writes 2026-12-25-11-45-25-+0000; other issuers write seconds. */
function readTime(raw: unknown): number | null {
  if (typeof raw === "number") return raw * 1000;
  const part = /^(\d{4}-\d{2}-\d{2})-(\d{2})-(\d{2})-(\d{2})-([+-]\d{2})(\d{2})$/.exec(String(raw ?? ""));
  if (!part) return null;
  const time = Date.parse(`${part[1]}T${part[2]}:${part[3]}:${part[4]}${part[5]}:${part[6]}`);
  return Number.isNaN(time) ? null : time;
}

function readTimes(token: string): TokenTimes | null {
  try {
    const middle = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const outer = JSON.parse(atob(middle)) as { payload?: unknown };
    const inner = (typeof outer.payload === "string" ? JSON.parse(outer.payload) : outer) as {
      exp?: unknown;
      origIat?: unknown;
      iat?: unknown;
    };
    const endsAt = readTime(inner.exp);
    if (endsAt === null) return null;
    const madeAt = readTime(inner.origIat ?? inner.iat);
    return { endsAt, lastsMs: madeAt === null ? Infinity : endsAt - madeAt };
  } catch {
    return null;
  }
}

/** The last token this page was given, and when, by this device's own clock. */
let given: { token: string; at: number } | null = null;

export function noteTokenGiven(token: string): void {
  given = { token, at: Date.now() };
}

/**
 * True when the token has ended. One this page was just given is measured from
 * then, so a device whose clock is wrong renews once and not for every request.
 * A token that does not say when it ends never counts as ended.
 */
export function signInHasEnded(token: string): boolean {
  const times = readTimes(token);
  if (!times) return false;
  const endsAt = given?.token === token ? given.at + times.lastsMs : times.endsAt;
  return Date.now() > endsAt - EARLY_MS;
}

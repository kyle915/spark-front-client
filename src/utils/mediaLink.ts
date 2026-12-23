/**
 * Spark file links look like
 *   https://<api>/api/public/media/o/<kid>.<payload>.<signature>/<filename>
 * where the payload is base64url JSON: `b` is the file key and `e` is when the
 * link stops opening. `e: 0` means it never stops.
 */
const MEDIA_PATH = "/api/public/media/o/";

function readPayload(url: string): { b?: unknown; e?: unknown } | null {
  const path = url.split(/[?#]/)[0] ?? "";
  const at = path.indexOf(MEDIA_PATH);
  if (at < 0) return null;
  const token = path.slice(at + MEDIA_PATH.length).split("/")[0] ?? "";
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const data: unknown = JSON.parse(atob(padded));
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

/**
 * True only for a Spark file link that keeps opening. Use it before a link is
 * saved somewhere it will be read later. A link that ends, a signed upload
 * address and a plain storage address are all false.
 */
export function isLastingMediaLink(url: string | null | undefined): boolean {
  const raw = (url ?? "").trim();
  if (!/^https?:\/\//i.test(raw)) return false;
  const payload = readPayload(raw);
  return Boolean(payload && typeof payload.b === "string" && payload.b && payload.e === 0);
}

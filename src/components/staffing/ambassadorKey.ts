import { tenantKey } from "@/components/pages/staffing/staffingBoardScope";

/**
 * One form for an ambassador's id. The server sends a bare "39" in some
 * answers and a Relay global id for the same person in others ("Ambassador:39"
 * and "AmbassadorType:39" in base64), so ids are only ever compared like this.
 */
export function ambassadorKey(id: string | number | null | undefined): string {
  const raw = String(id ?? "").trim();
  return tenantKey(raw) ?? raw;
}

/** A set of ids to ask with `has(ambassadorKey(id))`. */
export function ambassadorKeys(
  ids: Iterable<string | number | null | undefined>,
): Set<string> {
  const keys = new Set<string>();
  for (const id of ids) {
    const key = ambassadorKey(id);
    if (key) keys.add(key);
  }
  return keys;
}

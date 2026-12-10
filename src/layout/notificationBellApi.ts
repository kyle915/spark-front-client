/**
 * Lightweight GraphQL & localStorage helpers shared by `NotificationBell`
 * (always mounted in the topbar) and its lazy-loaded `NotificationBellPopover`.
 */

export async function postNotificationGql<T>(
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch(import.meta.env.VITE_GRAPHQL_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `JWT ${localStorage.getItem("@token") ?? ""}`,
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(
      json.errors.map((e: { message: string }) => e.message).join("; "),
    );
  }
  return json.data as T;
}

function seenAnnouncementsKey(tenantId: string | null | undefined): string {
  return `spark.announcements.seen:${tenantId || "global"}`;
}

export function readSeenAnnouncementsTimestamp(
  tenantId: string | null | undefined,
): string | null {
  try {
    return localStorage.getItem(seenAnnouncementsKey(tenantId));
  } catch {
    return null;
  }
}

export function writeSeenAnnouncementsTimestamp(
  tenantId: string | null | undefined,
): void {
  try {
    localStorage.setItem(
      seenAnnouncementsKey(tenantId),
      new Date().toISOString(),
    );
  } catch {
    /* ignore storage errors */
  }
}

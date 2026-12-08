import { useCallback, useEffect, useRef, useState } from "react";
import { BellIcon } from "@heroicons/react/24/outline";
import useSparkRole from "@/hooks/useSparkRole";
import { useAuthStore } from "@/store/authStore";
import {
  LAYER_PRIORITY,
  useDismissableLayer,
  useEscapeClose,
} from "@/hooks/useEscapeClose";

/**
 * Admin notification center — a header bell that surfaces shift events the
 * Ignite team needs to catch: pending shift-extension requests (with inline
 * Approve / Decline), plus the recent feed of running-late / can't-make-it
 * alerts. Backed by the Spark schema (myNotifications / pendingShiftExtensions
 * / resolveShiftExtension / markNotificationsRead). Admin-only.
 *
 * Uses the raw postGql pattern (same as DeleteJobModal) — no Relay codegen.
 */

async function postGql<T>(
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

type PendingExtension = {
  uuid: string;
  baName: string;
  venue: string;
  minutesRequested: number;
  reason: string;
  createdAt: string;
};
type FeedItem = {
  uuid: string;
  title: string;
  body: string;
  kind: string;
  createdAt: string;
  read: boolean;
};
type AnnouncementItem = {
  uuid: string;
  title: string;
  body: string;
  audience: string;
  publishedAt: string | null;
  createdByName: string;
};

const UNREAD_Q = `query { myUnreadNotificationCount }`;
const ANNOUNCEMENT_UNREAD_Q = `query AnnUnread($since: String, $tenantId: ID) {
  myAnnouncementsUnreadCount(since: $since, tenantId: $tenantId)
}`;
const ANNOUNCEMENT_FEED_Q = `query AnnFeed($tenantId: ID) {
  myAnnouncements(tenantId: $tenantId) {
    uuid
    title
    body
    audience
    publishedAt
    createdByName
  }
}`;
const FEED_Q = `query {
  pendingShiftExtensions(limit: 50) { uuid baName venue minutesRequested reason createdAt }
  myNotifications(limit: 30) { uuid title body kind createdAt read }
}`;

function seenAnnouncementsKey(tenantId: string | null | undefined): string {
  return `spark.announcements.seen:${tenantId || "global"}`;
}
function readSeenTimestamp(tenantId: string | null | undefined): string | null {
  try {
    return localStorage.getItem(seenAnnouncementsKey(tenantId));
  } catch {
    return null;
  }
}
function writeSeenTimestamp(tenantId: string | null | undefined): void {
  try {
    localStorage.setItem(seenAnnouncementsKey(tenantId), new Date().toISOString());
  } catch {
    /* ignore storage errors */
  }
}
const MARK_READ_M = `mutation { markNotificationsRead }`;
const DISMISS_M = `mutation Dismiss($uuids: [ID!]) { dismissNotifications(uuids: $uuids) }`;
const RESOLVE_M = `mutation Resolve($input: ResolveShiftExtensionInput!) {
  resolveShiftExtension(input: $input) { success message extension { id status approvedMinutes } }
}`;

const ago = (iso: string) => {
  if (!iso) return "";
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return "";
  const s = Math.max(0, Math.floor((Date.now() - d) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

export default function NotificationBell() {
  const { isAdmin } = useSparkRole();
  const tenantId = useAuthStore((s) => s.tenantId);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [pending, setPending] = useState<PendingExtension[]>([]);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // Which pending row is being confirmed (+ which decision) and the required
  // reason note. Approve/Decline first reveal the note field — you can't
  // resolve without writing a reason (it's sent to the BA).
  const [confirm, setConfirm] = useState<
    { uuid: string; decision: "approve" | "decline" } | null
  >(null);
  const [reasonText, setReasonText] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(async () => {
    try {
      const since = readSeenTimestamp(tenantId);
      const [notifCount, annCount] = await Promise.all([
        isAdmin
          ? postGql<{ myUnreadNotificationCount: number }>(UNREAD_Q)
              .then((d) => d.myUnreadNotificationCount ?? 0)
              .catch(() => 0)
          : Promise.resolve(0),
        postGql<{ myAnnouncementsUnreadCount: number }>(ANNOUNCEMENT_UNREAD_Q, {
          since,
          tenantId: tenantId || null,
        })
          .then((d) => d.myAnnouncementsUnreadCount ?? 0)
          .catch(() => 0),
      ]);
      setUnread(notifCount + annCount);
    } catch {
      /* silent — a transient failure shouldn't break the header */
    }
  }, [isAdmin, tenantId]);

  // Poll the unread badge while mounted (admins + clients).
  useEffect(() => {
    refreshCount();
    const t = setInterval(refreshCount, 30000);
    return () => clearInterval(t);
  }, [refreshCount]);

  // Close on Escape and outside click; inner reason confirmation closes before outer popover.
  useDismissableLayer(open, () => setOpen(false), ref, {
    priority: LAYER_PRIORITY.MENU,
    saving: Boolean(busy),
  });
  useEscapeClose(
    open && confirm !== null,
    () => {
      setConfirm(null);
      setReasonText("");
      setErr(null);
    },
    {
      priority: LAYER_PRIORITY.MENU + 1,
      saving: Boolean(busy),
    },
  );

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const [adminRes, annRes] = await Promise.all([
        isAdmin
          ? postGql<{
              pendingShiftExtensions: PendingExtension[];
              myNotifications: FeedItem[];
            }>(FEED_Q)
          : Promise.resolve({ pendingShiftExtensions: [], myNotifications: [] }),
        postGql<{ myAnnouncements: AnnouncementItem[] }>(ANNOUNCEMENT_FEED_Q, {
          tenantId: tenantId || null,
        }).catch(() => ({ myAnnouncements: [] })),
      ]);
      setPending(adminRes.pendingShiftExtensions ?? []);
      setFeed(adminRes.myNotifications ?? []);
      setAnnouncements(annRes.myAnnouncements ?? []);
      writeSeenTimestamp(tenantId);
      // Opening the panel clears the unread badge.
      if (isAdmin) {
        try {
          await postGql(MARK_READ_M);
        } catch {
          /* non-fatal */
        }
      }
      setUnread(0);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, tenantId]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) load();
  };

  const resolve = async (
    uuid: string,
    decision: "approve" | "decline",
    reason: string,
  ) => {
    if (busy) return;
    if (!reason.trim()) {
      setErr("Add a quick note for the BA first.");
      return;
    }
    setBusy(uuid);
    setErr(null);
    try {
      const d = await postGql<{
        resolveShiftExtension: { success: boolean; message: string };
      }>(RESOLVE_M, {
        input: { extensionUuid: uuid, decision, reason: reason.trim() },
      });
      if (d.resolveShiftExtension?.success) {
        setPending((p) => p.filter((x) => x.uuid !== uuid));
        setConfirm(null);
        setReasonText("");
      } else {
        setErr(d.resolveShiftExtension?.message || "Couldn't update that.");
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  // Clear (delete) notifications — one uuid, or all (undefined). Optimistic.
  const clear = async (uuid?: string) => {
    const prev = feed;
    setFeed((f) => (uuid ? f.filter((n) => n.uuid !== uuid) : []));
    try {
      await postGql(DISMISS_M, { uuids: uuid ? [uuid] : null });
      refreshCount();
    } catch (e) {
      setFeed(prev); // roll back on failure
      setErr((e as Error).message);
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={toggle}
        className="relative w-9 h-9 rounded-lg flex items-center justify-center transition hover:opacity-85 cursor-pointer"
        style={{
          color: "var(--spark-text-secondary)",
          border: "1px solid var(--spark-border)",
          background: "transparent",
        }}
        aria-label="Notifications"
        title="Notifications"
      >
        <BellIcon className="w-4.5 h-4.5" style={{ width: 17, height: 17 }} />
        {unread > 0 && (
          <span
            className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-md text-[10px] font-bold tab-num flex items-center justify-center"
            style={{
              background: "var(--spark-badge-alert-bg, #c2410c)",
              color: "var(--spark-badge-alert-ink, #ffffff)",
            }}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 mt-2 w-[360px] max-w-[90vw] rounded-xl overflow-hidden z-50"
          style={{
            background: "var(--spark-surface, #ffffff)",
            border: "1px solid var(--spark-border)",
            boxShadow: "var(--spark-elev-2, 0 18px 36px rgba(20, 22, 15, 0.12))",
          }}
        >
          <div
            className="px-4 py-3 flex items-center justify-between"
            style={{ borderBottom: "1px solid var(--spark-border)" }}
          >
            <span
              className="mono text-[10px] font-semibold"
              style={{ letterSpacing: "0.16em", color: "var(--spark-text-meta)" }}
            >
              {isAdmin ? "NOTIFICATIONS" : "ANNOUNCEMENTS"}
            </span>
            <div className="flex items-center gap-3">
              {feed.length > 0 && (
                <button
                  onClick={() => clear()}
                  className="text-[11px] font-medium hover:underline cursor-pointer"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  Clear all
                </button>
              )}
              <button
                onClick={load}
                className="text-[11px] font-medium hover:underline cursor-pointer"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Refresh
              </button>
            </div>
          </div>

          <div className="max-h-[60vh] overflow-y-auto">
            {err && (
              <p className="px-4 py-3 text-[11px]" style={{ color: "var(--spark-orange)" }}>
                {err}
              </p>
            )}

            {/* Action needed — pending extension requests */}
            {pending.length > 0 && (
              <div className="px-3 pt-3">
                <p className="label-mini px-1 mb-1">ACTION NEEDED</p>
                {pending.map((p) => (
                  <div
                    key={p.uuid}
                    className="p-3 mb-2 rounded-xl"
                    style={{
                      background: "var(--spark-surface-2, var(--spark-bg))",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <p className="text-sm font-semibold" style={{ color: "var(--spark-text)" }}>
                      ⏱ {p.baName} · +{p.minutesRequested} min
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: "var(--spark-text-secondary)" }}>
                      {p.venue} · {ago(p.createdAt)}
                    </p>
                    {p.reason ? (
                      <p className="text-xs mt-1 italic" style={{ color: "var(--spark-text-secondary)" }}>
                        “{p.reason}”
                      </p>
                    ) : null}
                    {confirm?.uuid === p.uuid ? (
                      <div className="mt-2">
                        <textarea
                          autoFocus
                          rows={2}
                          value={reasonText}
                          onChange={(e) => setReasonText(e.target.value)}
                          placeholder={
                            confirm.decision === "approve"
                              ? "Note to the BA (required) — e.g. Approved, finish the demo."
                              : "Note to the BA (required) — e.g. Can't extend, store closes at 8."
                          }
                          className="w-full text-xs rounded-lg p-2"
                          style={{
                            background: "var(--spark-field-bg, var(--spark-surface))",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }}
                        />
                        <div className="flex gap-2 mt-2">
                          <button
                            disabled={busy === p.uuid || !reasonText.trim()}
                            onClick={() =>
                              resolve(p.uuid, confirm.decision, reasonText)
                            }
                            className="flex-1 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40"
                            style={
                              confirm.decision === "approve"
                                ? { background: "var(--spark-lime)", color: "var(--spark-on-accent)" }
                                : { background: "var(--spark-orange)", color: "var(--spark-on-accent)" }
                            }
                          >
                            {busy === p.uuid
                              ? "…"
                              : confirm.decision === "approve"
                                ? `Confirm approve +${p.minutesRequested}m`
                                : "Confirm decline"}
                          </button>
                          <button
                            disabled={busy === p.uuid}
                            onClick={() => {
                              setConfirm(null);
                              setReasonText("");
                              setErr(null);
                            }}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                            style={{
                              background: "transparent",
                              color: "var(--spark-text-secondary)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex gap-2 mt-2">
                        <button
                          onClick={() => {
                            setConfirm({ uuid: p.uuid, decision: "approve" });
                            setReasonText("");
                            setErr(null);
                          }}
                          className="flex-1 py-1.5 rounded-lg text-xs font-semibold"
                          style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)" }}
                        >
                          {`Approve +${p.minutesRequested}m`}
                        </button>
                        <button
                          onClick={() => {
                            setConfirm({ uuid: p.uuid, decision: "decline" });
                            setReasonText("");
                            setErr(null);
                          }}
                          className="flex-1 py-1.5 rounded-lg text-xs font-semibold"
                          style={{
                            background: "transparent",
                            color: "var(--spark-orange)",
                            border: "1px solid var(--spark-border)",
                          }}
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Announcements feed (for both Brand Clients & Admins) */}
            {announcements.length > 0 && (
              <div className="px-3 pt-3">
                <p className="label-mini px-1 mb-1">ANNOUNCEMENTS</p>
                {announcements.slice(0, 8).map((a) => (
                  <div
                    key={a.uuid}
                    className="p-2.5 mb-2 rounded-xl"
                    style={{
                      background: "var(--spark-surface-2, var(--spark-bg))",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <p className="text-xs font-semibold" style={{ color: "var(--spark-text)" }}>
                      {a.title}
                    </p>
                    {a.body ? (
                      <p
                        className="text-xs mt-1 whitespace-pre-wrap leading-snug"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        {a.body}
                      </p>
                    ) : null}
                    <p className="text-[10px] mt-1" style={{ color: "var(--spark-text-meta)" }}>
                      {a.publishedAt ? ago(a.publishedAt) : "Published"}
                      {a.createdByName ? ` · ${a.createdByName}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Recent feed */}
            <div className="px-3 py-3">
              {(pending.length > 0 || announcements.length > 0) && feed.length > 0 && (
                <p className="label-mini px-1 mb-1">RECENT</p>
              )}
              {loading ? (
                <p className="px-1 py-6 text-center text-xs text-base-content/50">Loading…</p>
              ) : feed.length === 0 && pending.length === 0 && announcements.length === 0 ? (
                <p className="px-1 py-8 text-center text-xs text-base-content/50">
                  {isAdmin ? "You're all caught up." : "No announcements yet."}
                </p>
              ) : (
                feed.map((n) => (
                  <div
                    key={n.uuid}
                    className="group flex gap-2.5 px-1 py-2"
                    style={{ borderBottom: "1px solid rgba(var(--spark-ink-rgb),0.04)" }}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold truncate">{n.title}</p>
                      {n.body ? (
                        <p className="text-xs mt-0.5" style={{ color: "var(--spark-text-secondary)" }}>
                          {n.body}
                        </p>
                      ) : null}
                      <p className="text-[10px] mt-0.5 text-base-content/40">{ago(n.createdAt)}</p>
                    </div>
                    <button
                      onClick={() => clear(n.uuid)}
                      title="Clear this notification"
                      aria-label="Clear notification"
                      className="shrink-0 self-start w-5 h-5 rounded-full text-base-content/40 hover:text-error hover:bg-base-300/40 flex items-center justify-center leading-none"
                    >
                      ×
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

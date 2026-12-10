import { useCallback, useEffect, useState } from "react";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import {
  postNotificationGql,
  writeSeenAnnouncementsTimestamp,
} from "./notificationBellApi";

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

export interface NotificationBellPopoverProps {
  isAdmin: boolean;
  tenantId: string | number | null | undefined;
  onUnreadCleared: () => void;
  onRefreshCount: () => void;
  onBusyChange: (busy: boolean) => void;
}

export default function NotificationBellPopover({
  isAdmin,
  tenantId,
  onUnreadCleared,
  onRefreshCount,
  onBusyChange,
}: NotificationBellPopoverProps) {
  const [pending, setPending] = useState<PendingExtension[]>([]);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // Which pending row is being confirmed (+ which decision) and the required
  // reason note. Approve/Decline first reveal the note field — you can't
  // resolve without writing a reason (it's sent to the BA).
  const [confirm, setConfirm] = useState<
    { uuid: string; decision: "approve" | "decline" } | null
  >(null);
  const [reasonText, setReasonText] = useState("");

  useEffect(() => {
    onBusyChange(Boolean(busy));
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);

  useEscapeClose(
    confirm !== null,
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
      const normalizedTenantId = tenantId ? String(tenantId) : null;
      const [adminRes, annRes] = await Promise.all([
        isAdmin
          ? postNotificationGql<{
              pendingShiftExtensions: PendingExtension[];
              myNotifications: FeedItem[];
            }>(FEED_Q)
          : Promise.resolve({ pendingShiftExtensions: [], myNotifications: [] }),
        postNotificationGql<{ myAnnouncements: AnnouncementItem[] }>(
          ANNOUNCEMENT_FEED_Q,
          { tenantId: normalizedTenantId },
        ).catch(() => ({ myAnnouncements: [] })),
      ]);
      setPending(adminRes.pendingShiftExtensions ?? []);
      setFeed(adminRes.myNotifications ?? []);
      setAnnouncements(annRes.myAnnouncements ?? []);
      writeSeenAnnouncementsTimestamp(normalizedTenantId);
      // Opening the panel clears the unread badge.
      if (isAdmin) {
        try {
          await postNotificationGql(MARK_READ_M);
        } catch {
          /* non-fatal */
        }
      }
      onUnreadCleared();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, tenantId, onUnreadCleared]);

  useEffect(() => {
    void load();
  }, [load]);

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
      const d = await postNotificationGql<{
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
      await postNotificationGql(DISMISS_M, { uuids: uuid ? [uuid] : null });
      onRefreshCount();
    } catch (e) {
      setFeed(prev); // roll back on failure
      setErr((e as Error).message);
    }
  };

  return (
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
              onClick={() => void clear()}
              className="text-[11px] font-medium hover:underline cursor-pointer"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Clear all
            </button>
          )}
          <button
            onClick={() => void load()}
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
                          void resolve(p.uuid, confirm.decision, reasonText)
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
                  onClick={() => void clear(n.uuid)}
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
  );
}

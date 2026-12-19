import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { ArrowUpRight, CheckCheck, Clock, X } from "lucide-react";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import { LeafTabs } from "@/motion/LeafTabs";
import { useOpsQueueKeyboard } from "@/shared/useOpsQueueKeyboard";
import {
  isActionNeededNotification,
  postNotificationGql,
  resolveNotificationHref,
  writeSeenAnnouncementsTimestamp,
  type NotificationFeedItem,
} from "./notificationBellApi";

type PendingExtension = {
  uuid: string;
  baName: string;
  venue: string;
  minutesRequested: number;
  reason: string;
  createdAt: string;
};

type AnnouncementItem = {
  uuid: string;
  title: string;
  body: string;
  audience: string;
  publishedAt: string | null;
  createdByName: string;
};

type FilterTab = "all" | "unread" | "action";

type CachedBellSnapshot = {
  feed: NotificationFeedItem[];
  pending: PendingExtension[];
  announcements: AnnouncementItem[];
  fetchedAt: number;
};

const BELL_SNAPSHOT_CACHE = new Map<string, CachedBellSnapshot>();

function bellCacheKey(
  isAdmin: boolean,
  tenantId: string | number | null | undefined,
): string {
  return `${isAdmin ? "admin" : "client"}:${tenantId ? String(tenantId) : "all"}`;
}

function syncBellSnapshotCache(
  cacheKey: string,
  patch: Partial<Pick<CachedBellSnapshot, "feed" | "pending" | "announcements">>,
  fallback: Pick<CachedBellSnapshot, "feed" | "pending" | "announcements">,
) {
  const existing = BELL_SNAPSHOT_CACHE.get(cacheKey);
  BELL_SNAPSHOT_CACHE.set(cacheKey, {
    feed: patch.feed ?? existing?.feed ?? fallback.feed,
    pending: patch.pending ?? existing?.pending ?? fallback.pending,
    announcements:
      patch.announcements ?? existing?.announcements ?? fallback.announcements,
    fetchedAt: Date.now(),
  });
}

// eslint-disable-next-line react-refresh/only-export-components
export function clearNotificationBellCache() {
  BELL_SNAPSHOT_CACHE.clear();
}

const APPROVE_EXTENSION_PRESETS = [
  "Approved — finish strong",
  "Approved — wrap up current shoppers",
  "Approved — log final time on recap",
] as const;

const DECLINE_EXTENSION_PRESETS = [
  "Store hard-stop at scheduled end",
  "Budget capped at scheduled hours",
  "Wrap on time and submit recap",
] as const;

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

const FEED_Q = `query NotificationFeed {
  myNotifications(limit: 30) { uuid title body kind dataJson createdAt read }
}`;

const ADMIN_EXTENSIONS_Q = `query PendingShiftExtensions {
  pendingShiftExtensions(limit: 50) { uuid baName venue minutesRequested reason createdAt }
}`;

const MARK_READ_M = `mutation MarkNotificationsRead($uuids: [ID!]) {
  markNotificationsRead(uuids: $uuids)
}`;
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
  onClose?: () => void;
  onUnreadCleared: () => void;
  onRefreshCount: () => void;
  onBusyChange: (busy: boolean) => void;
}

export default function NotificationBellPopover({
  isAdmin,
  tenantId,
  onClose,
  onUnreadCleared,
  onRefreshCount,
  onBusyChange,
}: NotificationBellPopoverProps) {
  const navigate = useNavigate();
  const initialCached = BELL_SNAPSHOT_CACHE.get(bellCacheKey(isAdmin, tenantId));
  const [pending, setPending] = useState<PendingExtension[]>(
    () => initialCached?.pending ?? [],
  );
  const [feed, setFeed] = useState<NotificationFeedItem[]>(
    () => initialCached?.feed ?? [],
  );
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>(
    () => initialCached?.announcements ?? [],
  );
  const [filter, setFilter] = useState<FilterTab>("all");
  const [loading, setLoading] = useState(() => !initialCached);
  const [revalidating, setRevalidating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Which pending row is being confirmed (+ which decision) and the required
  // reason note. Approve/Decline first reveal the note field — you can't
  // resolve without writing a reason (it's sent to the BA).
  const [confirm, setConfirm] = useState<
    { uuid: string; decision: "approve" | "decline" } | null
  >(null);
  const [reasonText, setReasonText] = useState("");
  const [focusedIdx, setFocusedIdx] = useState(-1);

  useEffect(() => {
    onBusyChange(Boolean(busy) || markingAllRead);
    return () => onBusyChange(false);
  }, [busy, markingAllRead, onBusyChange]);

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
    const cacheKey = bellCacheKey(isAdmin, tenantId);
    const hasCached = BELL_SNAPSHOT_CACHE.has(cacheKey);
    if (!hasCached) {
      setLoading(true);
    } else {
      const cached = BELL_SNAPSHOT_CACHE.get(cacheKey);
      if (cached) {
        setFeed(cached.feed);
        setPending(cached.pending);
        setAnnouncements(cached.announcements);
        setLoading(false);
      }
      setRevalidating(true);
    }
    setErr(null);
    try {
      const normalizedTenantId = tenantId ? String(tenantId) : null;
      const [notifRes, extRes, annRes] = await Promise.all([
        postNotificationGql<{ myNotifications: NotificationFeedItem[] }>(FEED_Q),
        isAdmin
          ? postNotificationGql<{
              pendingShiftExtensions: PendingExtension[];
            }>(ADMIN_EXTENSIONS_Q).catch(() => ({ pendingShiftExtensions: [] }))
          : Promise.resolve({ pendingShiftExtensions: [] }),
        postNotificationGql<{ myAnnouncements: AnnouncementItem[] }>(
          ANNOUNCEMENT_FEED_Q,
          { tenantId: normalizedTenantId },
        ).catch(() => ({ myAnnouncements: [] })),
      ]);
      const nextFeed = notifRes.myNotifications ?? [];
      const nextPending = extRes.pendingShiftExtensions ?? [];
      const nextAnnouncements = annRes.myAnnouncements ?? [];
      setFeed(nextFeed);
      setPending(nextPending);
      setAnnouncements(nextAnnouncements);
      BELL_SNAPSHOT_CACHE.set(cacheKey, {
        feed: nextFeed,
        pending: nextPending,
        announcements: nextAnnouncements,
        fetchedAt: Date.now(),
      });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
      setRevalidating(false);
    }
  }, [isAdmin, tenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  const unreadCount = useMemo(
    () => feed.filter((n) => !n.read).length,
    [feed],
  );

  const actionFeed = useMemo(
    () => feed.filter((n) => isActionNeededNotification(n)),
    [feed],
  );

  const actionCount = (isAdmin ? pending.length : 0) + actionFeed.length;

  const visibleFeed = useMemo(() => {
    if (filter === "unread") return feed.filter((n) => !n.read);
    if (filter === "action") return actionFeed;
    return feed;
  }, [feed, filter, actionFeed]);

  useEffect(() => {
    setFocusedIdx((prev) =>
      visibleFeed.length === 0 ? -1 : Math.min(prev, visibleFeed.length - 1),
    );
  }, [visibleFeed.length, filter]);

  useOpsQueueKeyboard({
    itemCount: visibleFeed.length,
    focusedIndex: focusedIdx,
    onFocusIndex: setFocusedIdx,
    enabled: confirm === null,
    onEnter: (idx) => {
      const target = visibleFeed[idx];
      if (target) {
        void handleNotificationClick(target);
      }
    },
  });

  const showPending = isAdmin && pending.length > 0 && filter !== "unread";
  const showAnnouncements = announcements.length > 0 && filter === "all";

  const markAllRead = async () => {
    if (markingAllRead) return;
    const cacheKey = bellCacheKey(isAdmin, tenantId);
    const prevFeed = feed;
    const nextFeed = feed.map((row) => (row.read ? row : { ...row, read: true }));
    const normalizedTenantId = tenantId ? String(tenantId) : null;
    setMarkingAllRead(true);
    setErr(null);
    setFeed(nextFeed);
    syncBellSnapshotCache(
      cacheKey,
      { feed: nextFeed },
      { feed: nextFeed, pending, announcements },
    );
    writeSeenAnnouncementsTimestamp(normalizedTenantId);
    onUnreadCleared();
    try {
      await postNotificationGql(MARK_READ_M, { uuids: null });
    } catch (e) {
      setFeed(prevFeed);
      syncBellSnapshotCache(
        cacheKey,
        { feed: prevFeed },
        { feed: prevFeed, pending, announcements },
      );
      setErr((e as Error).message);
      onRefreshCount();
    } finally {
      setMarkingAllRead(false);
    }
  };

  const handleNotificationClick = async (item: NotificationFeedItem) => {
    const href = resolveNotificationHref(item, { isAdmin });
    if (!item.read) {
      const cacheKey = bellCacheKey(isAdmin, tenantId);
      const nextFeed = feed.map((row) =>
        row.uuid === item.uuid ? { ...row, read: true } : row,
      );
      setFeed(nextFeed);
      syncBellSnapshotCache(
        cacheKey,
        { feed: nextFeed },
        { feed: nextFeed, pending, announcements },
      );
      void postNotificationGql(MARK_READ_M, { uuids: [item.uuid] })
        .then(() => {
          onRefreshCount();
        })
        .catch(() => {
          onRefreshCount();
        });
    }
    if (href) {
      navigate(href);
      onClose?.();
    }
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
    const cacheKey = bellCacheKey(isAdmin, tenantId);
    setBusy(uuid);
    setErr(null);
    try {
      const d = await postNotificationGql<{
        resolveShiftExtension: { success: boolean; message: string };
      }>(RESOLVE_M, {
        input: { extensionUuid: uuid, decision, reason: reason.trim() },
      });
      if (d.resolveShiftExtension?.success) {
        const nextPending = pending.filter((x) => x.uuid !== uuid);
        setPending(nextPending);
        syncBellSnapshotCache(
          cacheKey,
          { pending: nextPending },
          { feed, pending: nextPending, announcements },
        );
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
    const cacheKey = bellCacheKey(isAdmin, tenantId);
    const prev = feed;
    const nextFeed = uuid ? feed.filter((n) => n.uuid !== uuid) : [];
    setFeed(nextFeed);
    syncBellSnapshotCache(
      cacheKey,
      { feed: nextFeed },
      { feed: nextFeed, pending, announcements },
    );
    try {
      await postNotificationGql(DISMISS_M, { uuids: uuid ? [uuid] : null });
      onRefreshCount();
    } catch (e) {
      setFeed(prev); // roll back on failure
      syncBellSnapshotCache(
        cacheKey,
        { feed: prev },
        { feed: prev, pending, announcements },
      );
      setErr((e as Error).message);
    }
  };

  const hasVisibleContent =
    showPending || showAnnouncements || visibleFeed.length > 0;

  const emptyMessage =
    filter === "unread"
      ? "No unread notifications."
      : filter === "action"
        ? "No items need action right now."
        : "You're all caught up.";

  return (
    <>
      {onClose ? (
        <div
          data-testid="notif-mobile-scrim"
          aria-hidden="true"
          onClick={onClose}
          className="sm:hidden fixed inset-0 z-40"
          style={{
            background: "rgba(10, 11, 13, 0.44)",
            backdropFilter: "blur(2px)",
            WebkitBackdropFilter: "blur(2px)",
          }}
        />
      ) : null}

      <div
        role="dialog"
        aria-label="Notifications"
        data-testid="notification-bell-drawer"
        className="spark-popover spark-scale fixed inset-x-0 bottom-0 sm:inset-auto sm:absolute sm:right-0 sm:top-auto sm:mt-2 w-full sm:w-[396px] sm:max-w-[calc(100vw-2rem)] rounded-t-2xl sm:rounded-xl overflow-hidden z-50 pb-[env(safe-area-inset-bottom)] sm:pb-0 flex flex-col max-h-[82dvh] sm:max-h-none"
        style={{
          background: "var(--spark-surface)",
          border: "1px solid var(--spark-border)",
          boxShadow: "var(--spark-elev-2)",
          color: "var(--spark-text)",
        }}
      >
        {/* Mobile sheet drag-handle cue */}
        <div
          className="sm:hidden shrink-0 flex justify-center pt-2 pb-0.5"
          aria-hidden="true"
        >
          <span
            className="block h-1 w-9 rounded-full"
            style={{ background: "rgba(var(--spark-ink-rgb), 0.2)" }}
          />
        </div>

        {/* Header */}
        <div
          className="px-4 py-3 space-y-2.5 shrink-0"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="text-xs font-semibold tracking-tight"
                style={{ color: "var(--spark-text)" }}
              >
                Notifications
              </span>
              {unreadCount > 0 && (
                <span
                  className="inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-semibold tab-num"
                  style={{
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-orange)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  {unreadCount} unread
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                data-testid="notif-mark-all-read"
                disabled={markingAllRead || (unreadCount === 0 && announcements.length === 0)}
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-xs font-medium hover:underline disabled:opacity-40 disabled:no-underline cursor-pointer disabled:cursor-default"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                <CheckCheck size={12} strokeWidth={1.75} aria-hidden="true" />
                <span>Mark all read</span>
              </button>
              {feed.length > 0 && (
                <button
                  type="button"
                  onClick={() => void clear()}
                  className="text-xs font-medium hover:underline cursor-pointer"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Clear all
                </button>
              )}
              <button
                type="button"
                disabled={loading || revalidating}
                onClick={() => void load()}
                className="inline-flex items-center gap-1 text-xs font-medium hover:underline cursor-pointer disabled:opacity-60 disabled:no-underline"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {revalidating ? (
                  <span
                    aria-hidden="true"
                    className="inline-block h-1.5 w-1.5 rounded-full animate-pulse"
                    style={{ background: "var(--spark-text-meta)" }}
                  />
                ) : null}
                <span>{revalidating ? "Syncing…" : "Refresh"}</span>
              </button>
              {onClose ? (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close notifications"
                  className="sm:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer transition hover:opacity-80"
                  style={{
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <X size={14} strokeWidth={1.75} />
                </button>
              ) : null}
            </div>
          </div>

          {/* Segmented triage tabs */}
          <div data-testid="notif-filter-tabs">
            <LeafTabs<FilterTab>
              ariaLabel="Filter notifications"
              size="sm"
              value={filter}
              onChange={setFilter}
              className="w-full"
              options={[
                { key: "all", label: "All" },
                {
                  key: "unread",
                  label: "Unread",
                  count: unreadCount > 0 ? unreadCount : null,
                },
                {
                  key: "action",
                  label: "Action needed",
                  count: actionCount > 0 ? actionCount : null,
                },
              ]}
            />
          </div>
        </div>

        <div className="max-h-[62dvh] sm:max-h-[60dvh] overflow-y-auto spark-scroll-thin">
          {err && (
            <p
              className="px-4 py-3 text-xs"
              style={{ color: "var(--spark-orange)" }}
            >
              {err}
            </p>
          )}

          {/* Action needed — admin-only pending shift extension requests */}
          {showPending && (
            <div className="px-3 pt-3">
              <p
                className="text-xs font-medium px-1 mb-1.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Shift extensions awaiting approval
              </p>
              {pending.map((p) => (
                <div
                  key={p.uuid}
                  className="p-3 mb-2 rounded-xl"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <p
                    className="text-sm font-semibold flex items-center gap-1.5"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <Clock
                      size={14}
                      strokeWidth={1.75}
                      className="shrink-0"
                      style={{ color: "var(--spark-orange)" }}
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {p.baName} · +{p.minutesRequested} min
                    </span>
                  </p>
                  <p
                    className="text-xs mt-0.5"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {p.venue} · {ago(p.createdAt)}
                  </p>
                  {p.reason ? (
                    <p
                      className="text-xs mt-1 italic"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      “{p.reason}”
                    </p>
                  ) : null}
                  {confirm?.uuid === p.uuid ? (
                    <div
                      className="mt-2.5 pt-2.5 space-y-2"
                      style={{
                        borderTop:
                          "1px solid var(--spark-hairline, var(--spark-border))",
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-[11px] font-semibold"
                          style={{
                            color:
                              confirm.decision === "approve"
                                ? "var(--spark-text)"
                                : "var(--spark-orange)",
                          }}
                        >
                          {confirm.decision === "approve"
                            ? `Approve +${p.minutesRequested}m · Quick note`
                            : "Decline extension · Quick note"}
                        </span>
                      </div>
                      <div
                        className="flex flex-wrap gap-1.5"
                        role="group"
                        aria-label="Quick reply presets"
                      >
                        {(confirm.decision === "approve"
                          ? APPROVE_EXTENSION_PRESETS
                          : DECLINE_EXTENSION_PRESETS
                        ).map((preset) => {
                          const selected = reasonText.trim() === preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => {
                                setReasonText(preset);
                                setErr(null);
                              }}
                              className="px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors"
                              style={{
                                background: selected
                                  ? "var(--spark-surface)"
                                  : "transparent",
                                border: selected
                                  ? "1px solid var(--spark-text)"
                                  : "1px solid var(--spark-border)",
                                color: selected
                                  ? "var(--spark-text)"
                                  : "var(--spark-text-secondary)",
                              }}
                            >
                              {preset}
                            </button>
                          );
                        })}
                      </div>
                      <textarea
                        autoFocus
                        rows={2}
                        value={reasonText}
                        onChange={(e) => setReasonText(e.target.value)}
                        placeholder={
                          confirm.decision === "approve"
                            ? "Note to the BA (required) — e.g. Approved — finish strong."
                            : "Note to the BA (required) — e.g. Store hard-stop at scheduled end."
                        }
                        className="w-full text-xs rounded-lg px-2.5 py-2 outline-none resize-none"
                        style={{
                          background: "var(--spark-surface)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text)",
                        }}
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy === p.uuid || !reasonText.trim()}
                          onClick={() =>
                            void resolve(p.uuid, confirm.decision, reasonText)
                          }
                          className="flex-1 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40 cursor-pointer"
                          style={
                            confirm.decision === "approve"
                              ? {
                                  background: "var(--spark-lime)",
                                  color: "var(--spark-on-accent)",
                                }
                              : {
                                  background: "var(--spark-orange)",
                                  color: "var(--spark-on-accent)",
                                }
                          }
                        >
                          {busy === p.uuid
                            ? "…"
                            : confirm.decision === "approve"
                              ? `Confirm approve +${p.minutesRequested}m`
                              : "Confirm decline"}
                        </button>
                        <button
                          type="button"
                          disabled={busy === p.uuid}
                          onClick={() => {
                            setConfirm(null);
                            setReasonText("");
                            setErr(null);
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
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
                        type="button"
                        onClick={() => {
                          setConfirm({ uuid: p.uuid, decision: "approve" });
                          setReasonText("");
                          setErr(null);
                        }}
                        className="flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                        style={{
                          background: "var(--spark-lime)",
                          color: "var(--spark-on-accent)",
                        }}
                      >
                        {`Approve +${p.minutesRequested}m`}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirm({ uuid: p.uuid, decision: "decline" });
                          setReasonText("");
                          setErr(null);
                        }}
                        className="flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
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
          {showAnnouncements && (
            <div className="px-3 pt-3">
              <p
                className="text-xs font-medium px-1 mb-1.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Workspace announcements
              </p>
              {announcements.slice(0, 8).map((a) => (
                <div
                  key={a.uuid}
                  className="p-2.5 mb-2 rounded-xl"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <p
                    className="text-xs font-semibold"
                    style={{ color: "var(--spark-text)" }}
                  >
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
                  <p
                    className="text-xs mt-1"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {a.publishedAt ? ago(a.publishedAt) : "Published"}
                    {a.createdByName ? ` · ${a.createdByName}` : ""}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Recent notifications feed */}
          <div className="px-3 py-3">
            {(showPending || showAnnouncements) && visibleFeed.length > 0 && (
              <p
                className="text-xs font-medium px-1 mb-1.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Recent
              </p>
            )}
            {loading ? (
              <div
                className="space-y-1.5"
                aria-busy="true"
                aria-label="Loading notifications"
              >
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2.5 px-2.5 py-2.5 rounded-xl"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  >
                    <div className="skeleton-block mt-1.5 h-2 w-2 rounded-full shrink-0" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="skeleton-block h-3.5 w-3/4 rounded" />
                      <div className="skeleton-block h-3 w-full rounded" />
                      <div className="skeleton-block h-2.5 w-16 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : !hasVisibleContent ? (
              <p
                className="px-1 py-8 text-center text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {emptyMessage}
              </p>
            ) : (
              <div className="space-y-1">
                {visibleFeed.map((n, idx) => {
                  const href = resolveNotificationHref(n, { isAdmin });
                  const isUnread = !n.read;
                  const isFocused = idx === focusedIdx;
                  return (
                    <div
                      key={n.uuid}
                      data-testid={`notif-row-${n.uuid}`}
                      data-unread={isUnread ? "true" : "false"}
                      data-focused={isFocused ? "true" : undefined}
                      className="group flex items-start gap-1.5 rounded-xl transition-colors"
                      style={{
                        background: isFocused
                          ? "var(--spark-selected-row, var(--spark-surface-2))"
                          : isUnread
                            ? "var(--spark-surface-2)"
                            : "transparent",
                        border: isFocused
                          ? "1px solid var(--spark-text)"
                          : isUnread
                            ? "1px solid var(--spark-border)"
                            : "1px solid transparent",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => void handleNotificationClick(n)}
                        className="flex-1 min-w-0 flex items-start gap-2.5 px-2.5 py-2.5 text-left rounded-xl cursor-pointer transition-colors hover:bg-[rgba(var(--spark-ink-rgb),0.04)]"
                        style={{
                          background: "transparent",
                          border: "none",
                        }}
                      >
                        <span
                          className="mt-1.5 h-2 w-2 rounded-full shrink-0"
                          aria-label={isUnread ? "Unread" : undefined}
                          style={{
                            background: isUnread
                              ? "var(--spark-orange)"
                              : "transparent",
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-1.5">
                            <p
                              className={`text-xs leading-snug ${isUnread ? "font-semibold" : "font-medium"}`}
                              style={{
                                color: isUnread
                                  ? "var(--spark-text)"
                                  : "var(--spark-text-secondary)",
                              }}
                            >
                              {n.title}
                            </p>
                            {href ? (
                              <ArrowUpRight
                                size={13}
                                strokeWidth={1.75}
                                className="shrink-0 mt-0.5 opacity-60 group-hover:opacity-100 transition-opacity"
                                style={{ color: "var(--spark-text-meta)" }}
                                aria-hidden="true"
                              />
                            ) : null}
                          </div>
                          {n.body ? (
                            <p
                              className="text-xs mt-0.5 leading-snug"
                              style={{ color: "var(--spark-text-secondary)" }}
                            >
                              {n.body}
                            </p>
                          ) : null}
                          <p
                            className="text-xs mt-1 tab-num"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {ago(n.createdAt)}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        data-testid={`notif-dismiss-${n.uuid}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void clear(n.uuid);
                        }}
                        title="Dismiss notification"
                        aria-label="Dismiss notification"
                        className="shrink-0 self-start mt-1 mr-1 w-11 h-11 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer hover:bg-[rgba(var(--spark-ink-rgb),0.08)]"
                        style={{
                          background: "transparent",
                          border: "none",
                          color: "var(--spark-text-meta)",
                        }}
                      >
                        <X size={14} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { BellIcon } from "@heroicons/react/24/outline";
import useSparkRole from "@/hooks/useSparkRole";
import { useAuthStore } from "@/store/authStore";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import {
  postNotificationGql,
  readSeenAnnouncementsTimestamp,
} from "./notificationBellApi";

/**
 * Topbar notification & announcements bell.
 *
 * Keeps the header button + lightweight 30s unread-badge poller in the Layout
 * shell while lazy-loading the full interactive popover (shift extension
 * resolution, feed, and announcements) on first hover/focus or click.
 */

const loadNotificationBellPopover = () => import("./NotificationBellPopover");
const LazyNotificationBellPopover = lazy(loadNotificationBellPopover);

const UNREAD_Q = `query { myUnreadNotificationCount }`;
const ANNOUNCEMENT_UNREAD_Q = `query AnnUnread($since: String, $tenantId: ID) {
  myAnnouncementsUnreadCount(since: $since, tenantId: $tenantId)
}`;

export default function NotificationBell() {
  const { isAdmin } = useSparkRole();
  const tenantId = useAuthStore((s) => s.tenantId);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [popoverBusy, setPopoverBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const warmPopover = useCallback(() => {
    void loadNotificationBellPopover().catch(() => {});
  }, []);

  const refreshCount = useCallback(async () => {
    try {
      const normalizedTenantId = tenantId ? String(tenantId) : null;
      const since = readSeenAnnouncementsTimestamp(normalizedTenantId);
      const [notifCount, annCount] = await Promise.all([
        isAdmin
          ? postNotificationGql<{ myUnreadNotificationCount: number }>(UNREAD_Q)
              .then((d) => d.myUnreadNotificationCount ?? 0)
              .catch(() => 0)
          : Promise.resolve(0),
        postNotificationGql<{ myAnnouncementsUnreadCount: number }>(
          ANNOUNCEMENT_UNREAD_Q,
          {
            since,
            tenantId: normalizedTenantId,
          },
        )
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
    void refreshCount();
    const t = setInterval(() => {
      void refreshCount();
    }, 30000);
    return () => clearInterval(t);
  }, [refreshCount]);

  useDismissableLayer(open, () => setOpen(false), ref, {
    priority: LAYER_PRIORITY.MENU,
    saving: popoverBusy,
  });

  const handleUnreadCleared = useCallback(() => {
    setUnread(0);
  }, []);

  const handleRefreshCount = useCallback(() => {
    void refreshCount();
  }, [refreshCount]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onMouseEnter={warmPopover}
        onFocus={warmPopover}
        onClick={() => setOpen((v) => !v)}
        className="relative w-9 h-9 rounded-lg flex items-center justify-center transition hover:opacity-85 cursor-pointer"
        style={{
          color: "var(--spark-text-secondary)",
          border: "1px solid var(--spark-border)",
          background: "transparent",
        }}
        aria-label="Notifications"
        aria-expanded={open}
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
        <Suspense
          fallback={
            <div
              className="absolute right-0 mt-2 w-[360px] max-w-[90vw] rounded-xl p-4 z-50 text-center text-xs"
              style={{
                background: "var(--spark-surface, #ffffff)",
                border: "1px solid var(--spark-border)",
                boxShadow: "var(--spark-elev-2, 0 18px 36px rgba(20, 22, 15, 0.12))",
                color: "var(--spark-text-meta)",
              }}
            >
              Loading…
            </div>
          }
        >
          <LazyNotificationBellPopover
            isAdmin={isAdmin}
            tenantId={tenantId}
            onUnreadCleared={handleUnreadCleared}
            onRefreshCount={handleRefreshCount}
            onBusyChange={setPopoverBusy}
          />
        </Suspense>
      )}
    </div>
  );
}

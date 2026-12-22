import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell } from "lucide-react";
import useSparkRole from "@/hooks/useSparkRole";
import { useAuthStore } from "@/store/authStore";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import {
  postNotificationGql,
  readSeenAnnouncementsTimestamp,
} from "./notificationBellApi";
import { useNotificationBellStore } from "./notificationBellStore";

/**
 * Topbar notification & announcements bell.
 *
 * Keeps the header button + lightweight visibility-aware 30s unread-badge
 * poller in the Layout shell for both Brand Clients and Ignite Admins while
 * lazy-loading the full interactive triage drawer on first hover/focus or click.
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
  const { open, unread, setOpen, setUnread } = useNotificationBellStore();
  const [popoverBusy, setPopoverBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const warmPopover = useCallback(() => {
    void loadNotificationBellPopover().catch(() => {});
  }, []);

  const refreshCount = useCallback(async () => {
    try {
      const normalizedTenantId = tenantId ? String(tenantId) : null;
      const since = readSeenAnnouncementsTimestamp(normalizedTenantId);
      const [notifCount, annCount] = await Promise.all([
        postNotificationGql<{ myUnreadNotificationCount: number }>(UNREAD_Q)
          .then((d) => d.myUnreadNotificationCount ?? 0)
          .catch(() => 0),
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
  }, [tenantId, setUnread]);

  // Poll the unread badge every 30s while visible; catch up immediately on tab return.
  useEffect(() => {
    if (typeof document === "undefined" || !document.hidden) {
      void refreshCount();
    }
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void refreshCount();
    }, 30000);
    const onVisibilityChange = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        void refreshCount();
      }
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
    return () => {
      clearInterval(timer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
    };
  }, [refreshCount]);

  const handleClose = useCallback(() => {
    setOpen(false);
  }, [setOpen]);

  // The store outlives sign-out; the next person must not inherit the badge.
  useEffect(
    () => () => {
      setOpen(false);
      setUnread(0);
    },
    [setOpen, setUnread],
  );

  useDismissableLayer(open, handleClose, ref, {
    priority: LAYER_PRIORITY.MENU,
    saving: popoverBusy,
    ignoreRefs: [sheetRef],
  });

  const handleUnreadCleared = useCallback(() => {
    setUnread(0);
  }, [setUnread]);

  const handleRefreshCount = useCallback(() => {
    void refreshCount();
  }, [refreshCount]);

  const panel = open ? (
    <Suspense
      fallback={
        <div
          className="fixed inset-x-0 bottom-0 sm:inset-auto sm:absolute sm:right-0 sm:top-auto sm:mt-2 w-full sm:w-[396px] sm:max-w-[calc(100vw-2rem)] rounded-t-2xl sm:rounded-xl p-5 z-50 text-center text-xs"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
            boxShadow: "var(--spark-elev-2)",
            color: "var(--spark-text-meta)",
          }}
        >
          Loading notifications…
        </div>
      }
    >
      <LazyNotificationBellPopover
        isAdmin={isAdmin}
        tenantId={tenantId}
        onClose={handleClose}
        onUnreadCleared={handleUnreadCleared}
        onRefreshCount={handleRefreshCount}
        onBusyChange={setPopoverBusy}
      />
    </Suspense>
  ) : null;
  // Below md the bell is hidden and the phone menu opens the sheet. It has to
  // leave the header there: the header's backdrop-filter would otherwise trap
  // its fixed positioning.
  const phone =
    open &&
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(max-width: 767px)").matches);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        data-testid="notification-bell-trigger"
        onMouseEnter={warmPopover}
        onFocus={warmPopover}
        onClick={() => setOpen(!open)}
        className="spark-focus-ring relative hidden md:flex w-8 h-8 rounded-[8px] items-center justify-center transition-colors hover:bg-[var(--spark-surface-2)] active:scale-95 cursor-pointer"
        style={{
          color: open ? "var(--spark-text)" : "var(--spark-text-secondary)",
          border: "1px solid transparent",
          background: open ? "var(--spark-surface-2)" : "transparent",
        }}
        aria-label={unread > 0 ? `Notifications (${unread} unread)` : "Notifications"}
        aria-expanded={open}
        title="Notifications"
      >
        <Bell size={16} strokeWidth={1.85} aria-hidden="true" />
        {unread > 0 && (
          <span
            data-testid="notification-bell-badge"
            className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-md text-xs font-bold tab-num flex items-center justify-center"
            style={{
              background: "var(--spark-badge-alert-bg, #c2410c)",
              color: "var(--spark-badge-alert-ink, #ffffff)",
            }}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {phone && panel
        ? createPortal(
            <div ref={sheetRef} className="fixed top-0 right-3 z-50">
              {panel}
            </div>,
            document.body,
          )
        : panel}
    </div>
  );
}

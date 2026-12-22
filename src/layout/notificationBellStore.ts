import { create } from "zustand";

/**
 * Shared by the top-bar bell and the phone menu, which has no bell of its
 * own: one poller feeds both the desktop badge and the menu's unread dot.
 */
interface NotificationBellState {
  unread: number;
  open: boolean;
  setUnread: (unread: number) => void;
  setOpen: (open: boolean) => void;
}

export const useNotificationBellStore = create<NotificationBellState>(
  (set) => ({
    unread: 0,
    open: false,
    setUnread: (unread) => set({ unread }),
    setOpen: (open) => set({ open }),
  }),
);

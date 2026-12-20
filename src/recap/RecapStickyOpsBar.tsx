import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";

import {
  LAYER_PRIORITY,
  useDismissableLayer,
  useEscapeClose,
} from "@/hooks/useEscapeClose";
import {
  orderInlineActions,
  orderMenuActions,
  type RecapStickyAction,
} from "./recapStickyActions";

export type RecapStickyQueueNav = {
  index: number;
  total: number;
  prevHref: string | null;
  nextHref: string | null;
  onNavigate: (href: string) => void;
  /** True while the next recap page is still resolving. */
  pending?: boolean;
  /** Manual Approve & next — `a` keyboard shortcut when set. */
  onApproveNext?: (() => void) | null;
  /** Manual Send back / Decline — `d` keyboard shortcut when set. */
  onDecline?: (() => void) | null;
};

const menuItems = (menu: HTMLElement | null): HTMLButtonElement[] =>
  menu
    ? Array.from(
        menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
      ).filter((el) => !el.disabled && el.offsetParent !== null)
    : [];

/**
 * Fixed bottom bar for admin/ops recap detail — keeps Approve / Share
 * reachable while scrolling photo-first content. Dark Spark ops chrome.
 * Do not mount on client detail or public `/r/:token`.
 *
 * Always one row. `children` are the primary actions (Approve) and stay in
 * the bar at every width; `actions` are secondary and collapse into a single
 * "More" menu below the `xl` breakpoint. If a very long label still does not
 * fit, the row scrolls sideways rather than wrapping over the page.
 */
export function RecapStickyOpsBar({
  children,
  label = "Actions",
  queueNav,
  actions = [],
  onApprove,
  onDecline,
  onEdit,
}: {
  children: ReactNode;
  label?: string;
  queueNav?: RecapStickyQueueNav | null;
  actions?: RecapStickyAction[];
  /** Manual Approve / Approve & next — `a` keyboard shortcut (works with or without queueNav). */
  onApprove?: (() => void) | null;
  /** Manual Send back / Decline — `d` keyboard shortcut (works with or without queueNav). */
  onDecline?: (() => void) | null;
  /** Enter edit mode — `e` keyboard shortcut (works with or without queueNav). */
  onEdit?: (() => void) | null;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuOpenRef = useRef(false);
  menuOpenRef.current = menuOpen;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();

  // Move focus into the menu when it opens; close on Escape (with focus restore) or outside click.
  useEffect(() => {
    if (!menuOpen) return;
    menuItems(menuRef.current)[0]?.focus();
  }, [menuOpen]);

  const closeMenu = (refocus: boolean) => {
    setMenuOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  useEscapeClose(menuOpen, () => closeMenu(true), {
    priority: LAYER_PRIORITY.MENU,
  });
  useDismissableLayer(menuOpen, () => setMenuOpen(false), rootRef, {
    priority: LAYER_PRIORITY.MENU,
    closeOnEscape: false,
  });

  const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab") {
      setMenuOpen(false);
      return;
    }
    const items = menuItems(menuRef.current);
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (e.key === "ArrowDown") next = at < 0 ? 0 : (at + 1) % items.length;
    else if (e.key === "ArrowUp")
      next = at < 0 ? items.length - 1 : (at - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    if (next >= 0) {
      e.preventDefault();
      items[next].focus();
    }
  };

  const approveAction = onApprove ?? queueNav?.onApproveNext ?? null;
  const declineAction = onDecline ?? queueNav?.onDecline ?? null;
  const editAction = onEdit ?? null;

  useEffect(() => {
    if (!queueNav && !approveAction && !declineAction && !editAction) return;
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        el.isContentEditable
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      // Keys typed while the More menu is open belong to the menu.
      if (menuOpenRef.current) return;
      if (queueNav?.pending) return;
      if (queueNav && (e.key === "[" || e.key === "k")) {
        if (queueNav.prevHref) {
          e.preventDefault();
          queueNav.onNavigate(queueNav.prevHref);
        }
      } else if (queueNav && (e.key === "]" || e.key === "j")) {
        if (queueNav.nextHref) {
          e.preventDefault();
          queueNav.onNavigate(queueNav.nextHref);
        }
      } else if ((e.key === "a" || e.key === "A") && approveAction) {
        e.preventDefault();
        approveAction();
      } else if ((e.key === "d" || e.key === "D") && declineAction) {
        e.preventDefault();
        declineAction();
      } else if ((e.key === "e" || e.key === "E") && editAction) {
        e.preventDefault();
        editAction();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [queueNav, approveAction, declineAction, editAction]);

  const toneClass = (tone: RecapStickyAction["tone"]) =>
    tone === "danger"
      ? " recap-sticky-ops-danger"
      : tone === "active"
        ? " recap-sticky-ops-active"
        : "";
  const inlineActions = orderInlineActions(actions);
  const menuActions = orderMenuActions(actions);
  const firstDangerKey = menuActions.find((a) => a.tone === "danger")?.key;

  return (
    <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-3 z-40 mt-4 flex justify-center pointer-events-none">
      <div
        ref={rootRef}
        className="recap-sticky-ops pointer-events-auto relative max-w-full"
        style={{ bottom: 0 }}
        role="toolbar"
        aria-label="Recap actions"
      >
      {menuOpen && menuActions.length > 0 ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="More recap actions"
          className="recap-sticky-ops-menu"
          onKeyDown={onMenuKeyDown}
        >
          {menuActions.map((a) => (
            <button
              key={a.key}
              type="button"
              role="menuitem"
              disabled={a.disabled}
              title={a.title}
              onClick={() => {
                closeMenu(true);
                a.onClick();
              }}
              className={`recap-sticky-ops-menu-item text-sm font-semibold${toneClass(
                a.tone,
              )}${a.phoneOnly ? " recap-sticky-ops-phone-only" : ""}${
                a.key === firstDangerKey && menuActions.length > 1
                  ? " recap-sticky-ops-menu-divided"
                  : ""
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="recap-sticky-ops-row flex flex-nowrap items-center gap-2 sm:gap-2.5">
        <span className="recap-sticky-ops-label text-xs hidden md:inline shrink-0">
          {label}
        </span>
        {queueNav && queueNav.total > 0 && (
          <div
            className="recap-sticky-ops-queue flex items-center gap-1.5 pr-2 shrink-0"
            role="group"
            aria-label="Review queue navigation"
          >
            <button
              type="button"
              disabled={!queueNav.prevHref || queueNav.pending}
              onClick={() => {
                if (queueNav.prevHref) queueNav.onNavigate(queueNav.prevHref);
              }}
              className="recap-sticky-ops-nav inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap"
              title="Previous recap in queue ([ or k)"
              aria-label="Previous recap in queue"
            >
              <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden md:inline">Prev</span>
            </button>
            <span className="recap-sticky-ops-count mono text-xs px-1 whitespace-nowrap">
              {queueNav.pending
                ? "Loading…"
                : `${queueNav.index} of ${queueNav.total}`}
            </span>
            <button
              type="button"
              disabled={!queueNav.nextHref || queueNav.pending}
              onClick={() => {
                if (queueNav.nextHref) queueNav.onNavigate(queueNav.nextHref);
              }}
              className="recap-sticky-ops-nav inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap"
              title="Next recap in queue (] or j)"
              aria-label="Next recap in queue"
            >
              <span className="hidden md:inline">Next</span>
              <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        )}
        {inlineActions.length > 0 ? (
          <div className="recap-sticky-ops-inline items-center gap-1.5 shrink-0">
            {inlineActions.map((a) => (
              <button
                key={a.key}
                type="button"
                disabled={a.disabled}
                title={a.title}
                onClick={a.onClick}
                className={`recap-sticky-ops-btn px-4 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap${toneClass(
                  a.tone,
                )}`}
              >
                {a.label}
              </button>
            ))}
          </div>
        ) : null}
        {menuActions.length > 0 ? (
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? menuId : undefined}
            onClick={() => setMenuOpen((open) => !open)}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                setMenuOpen(true);
              }
            }}
            className="recap-sticky-ops-btn recap-sticky-ops-more px-3 sm:px-4 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap shrink-0"
            title="Share, edit, archive or delete this recap"
          >
            More
          </button>
        ) : null}
        <div className="recap-sticky-ops-primary flex flex-nowrap items-center gap-1.5 shrink-0 whitespace-nowrap">
          {children}
        </div>
        {(queueNav && queueNav.total > 0) ||
        approveAction ||
        declineAction ||
        editAction ? (
          // Shown on wide screens only — there is no keyboard to press on a phone.
          <span
            className="recap-sticky-ops-label text-xs hidden 2xl:inline shrink-0 whitespace-nowrap"
            aria-label={[
              queueNav && queueNav.total > 0 ? "J next, K previous" : null,
              approveAction ? "A approve" : null,
              declineAction ? "D send back" : null,
              editAction ? "E edit" : null,
            ]
              .filter(Boolean)
              .join(", ")}
          >
            {queueNav && queueNav.total > 0 ? (
              <>
                <kbd>J</kbd>/<kbd>K</kbd> move
              </>
            ) : null}
            {approveAction ? (
              <>
                {queueNav && queueNav.total > 0 ? " · " : ""}
                <kbd>A</kbd> approve
              </>
            ) : null}
            {declineAction ? (
              <>
                {(queueNav && queueNav.total > 0) || approveAction ? " · " : ""}
                <kbd>D</kbd> send back
              </>
            ) : null}
            {editAction ? (
              <>
                {(queueNav && queueNav.total > 0) ||
                approveAction ||
                declineAction
                  ? " · "
                  : ""}
                <kbd>E</kbd> edit
              </>
            ) : null}
          </span>
        ) : null}
      </div>
      </div>
    </div>
  );
}

export default RecapStickyOpsBar;

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";

export const COLLAPSE_KEY = "spark-sidebar-collapsed";

/** Between a phone and this width the full sidebar leaves a page too little room, so it starts as the icon rail. */
const NARROW = "(min-width: 768px) and (max-width: 1099.98px)";
const NARROW_KEY = `${COLLAPSE_KEY}-narrow`;

const narrowQuery = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(NARROW)
    : null;

/** Each of the two widths keeps the person's own choice. Without one, only the narrow one starts closed. */
function readCollapsed(narrow: boolean): boolean {
  try {
    const chosen = narrow ? localStorage.getItem(NARROW_KEY) : localStorage.getItem(COLLAPSE_KEY);
    return chosen === null ? narrow : chosen === "1";
  } catch {
    return narrow;
  }
}

/** For the placeholder drawn before the real sidebar, so the page does not step sideways. */
// eslint-disable-next-line react-refresh/only-export-components
export const sidebarStartsCollapsed = () => readCollapsed(narrowQuery()?.matches ?? false);

function saveCollapsed(narrow: boolean, collapsed: boolean): void {
  const value = collapsed ? "1" : "0";
  try {
    if (narrow) localStorage.setItem(NARROW_KEY, value);
    else localStorage.setItem(COLLAPSE_KEY, value);
  } catch {
    /* ignore */
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable || Boolean(target.closest('[contenteditable="true"]'));
}

type MobileNavContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  toggleCollapsed: () => void;
};

const MobileNavContext = createContext<MobileNavContextValue | null>(null);

export function MobileNavProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [narrow, setNarrow] = useState(() => narrowQuery()?.matches ?? false);
  const [collapsed, setCollapsedState] = useState<boolean>(() => readCollapsed(narrow));
  const { pathname } = useLocation();

  useEffect(() => {
    const query = narrowQuery();
    if (!query) return;
    const follow = () => {
      setNarrow(query.matches);
      setCollapsedState(readCollapsed(query.matches));
    };
    query.addEventListener?.("change", follow);
    return () => query.removeEventListener?.("change", follow);
  }, []);

  const setCollapsed = useCallback(
    (next: boolean) => {
      setCollapsedState(next);
      saveCollapsed(narrow, next);
    },
    [narrow],
  );

  const toggleCollapsed = useCallback(() => setCollapsed(!collapsed), [collapsed, setCollapsed]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEscapeClose(open, () => setOpen(false), { priority: LAYER_PRIORITY.SHEET });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "[" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !isEditableElement(e.target)
      ) {
        e.preventDefault();
        toggleCollapsed();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleCollapsed]);

  const toggle = useCallback(() => setOpen((v) => !v), []);

  const value = useMemo(
    () => ({
      open,
      setOpen,
      toggle,
      collapsed,
      setCollapsed,
      toggleCollapsed,
    }),
    [open, toggle, collapsed, setCollapsed, toggleCollapsed],
  );

  return (
    <MobileNavContext.Provider value={value}>
      {children}
    </MobileNavContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useMobileNav(): MobileNavContextValue {
  const ctx = useContext(MobileNavContext);
  if (!ctx) {
    return {
      open: false,
      setOpen: () => undefined,
      toggle: () => undefined,
      collapsed: false,
      setCollapsed: () => undefined,
      toggleCollapsed: () => undefined,
    };
  }
  return ctx;
}

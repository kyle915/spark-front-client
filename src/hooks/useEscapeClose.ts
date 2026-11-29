import { useEffect, useRef, type RefObject } from "react";
import { useLegalGateStore } from "@/legal/acceptance/legalGateStore";

export const LAYER_PRIORITY = {
  BASE: 5,
  FILTER: 10,
  MENU: 20,
  SHEET: 30,
  POPOVER: 35,
  TOP: 40,
} as const;

export interface UseEscapeCloseOptions {
  disabled?: boolean;
  saving?: boolean;
  ignoreWhileSaving?: boolean;
  priority?: number;
  preventDefault?: boolean;
  stopPropagation?: boolean;
}

export interface UseDismissableLayerOptions extends UseEscapeCloseOptions {
  ignoreRefs?: ReadonlyArray<RefObject<HTMLElement | null>>;
  ignoreElements?: ReadonlyArray<HTMLElement | null>;
  closeOnEscape?: boolean;
  closeOnOutsideClick?: boolean;
}

interface LayerEntry {
  id: symbol;
  seq: number;
  priority: number;
  saving: boolean;
  ignoreWhileSaving: boolean;
  preventDefault: boolean;
  stopPropagation: boolean;
  onClose: () => void;
}

const layers = new Map<symbol, LayerEntry>();
let nextSeq = 0;
let attachedWindow: Window | null = null;

function safeQuerySelector(selector: string): Element | null {
  if (typeof document === "undefined" || typeof document.querySelector !== "function") {
    return null;
  }
  try {
    return document.querySelector(selector);
  } catch {
    return null;
  }
}

function isLegalGateActive(): boolean {
  return Boolean(useLegalGateStore.getState().required || safeQuerySelector(".legal-gate"));
}

function hasOpenNativePopover(): boolean {
  return Boolean(safeQuerySelector(":popover-open"));
}

function findTopLayer(): LayerEntry | null {
  let top: LayerEntry | null = null;
  for (const entry of layers.values()) {
    if (
      !top ||
      entry.priority > top.priority ||
      (entry.priority === top.priority && entry.seq > top.seq)
    ) {
      top = entry;
    }
  }
  return top;
}

function handleGlobalEscapeCapture(e: KeyboardEvent): void {
  if (e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
  if (layers.size === 0) return;
  if (isLegalGateActive() || hasOpenNativePopover()) return;

  const top = findTopLayer();
  if (!top) return;

  if (top.preventDefault) e.preventDefault();
  if (top.stopPropagation) e.stopPropagation();

  if (top.saving && top.ignoreWhileSaving) return;
  top.onClose();
}

function syncGlobalListener(): void {
  const currentWin = typeof window !== "undefined" ? window : null;

  if (attachedWindow && (attachedWindow !== currentWin || layers.size === 0)) {
    if (typeof attachedWindow.removeEventListener === "function") {
      attachedWindow.removeEventListener("keydown", handleGlobalEscapeCapture, true);
    }
    attachedWindow = null;
  }

  if (
    layers.size > 0 &&
    !attachedWindow &&
    currentWin &&
    typeof currentWin.addEventListener === "function"
  ) {
    currentWin.addEventListener("keydown", handleGlobalEscapeCapture, true);
    attachedWindow = currentWin;
  }
}

export function resetEscapeLayersForTesting(): void {
  layers.clear();
  nextSeq = 0;
  syncGlobalListener();
}

export function useEscapeClose(
  isOpen: boolean,
  onClose: () => void,
  options?: UseEscapeCloseOptions,
): void {
  const disabled = Boolean(options?.disabled);
  const active = isOpen && !disabled;
  const priority = options?.priority ?? LAYER_PRIORITY.MENU;
  const saving = Boolean(options?.saving);
  const ignoreWhileSaving = options?.ignoreWhileSaving ?? true;
  const preventDefault = options?.preventDefault ?? true;
  const stopPropagation = options?.stopPropagation ?? true;

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const configRef = useRef({
    priority,
    saving,
    ignoreWhileSaving,
    preventDefault,
    stopPropagation,
  });
  configRef.current = {
    priority,
    saving,
    ignoreWhileSaving,
    preventDefault,
    stopPropagation,
  };

  const idRef = useRef<symbol | null>(null);
  if (!idRef.current) {
    idRef.current = Symbol("escape-layer");
  }

  useEffect(() => {
    if (!active) return;
    const id = idRef.current!;
    nextSeq += 1;
    layers.set(id, {
      id,
      seq: nextSeq,
      priority: configRef.current.priority,
      saving: configRef.current.saving,
      ignoreWhileSaving: configRef.current.ignoreWhileSaving,
      preventDefault: configRef.current.preventDefault,
      stopPropagation: configRef.current.stopPropagation,
      onClose: () => onCloseRef.current(),
    });
    syncGlobalListener();

    return () => {
      layers.delete(id);
      syncGlobalListener();
    };
  }, [active]);

  useEffect(() => {
    if (!active || !idRef.current) return;
    const existing = layers.get(idRef.current);
    if (!existing) return;
    existing.priority = priority;
    existing.saving = saving;
    existing.ignoreWhileSaving = ignoreWhileSaving;
    existing.preventDefault = preventDefault;
    existing.stopPropagation = stopPropagation;
  }, [active, priority, saving, ignoreWhileSaving, preventDefault, stopPropagation]);
}

export const useEscapeToClose = useEscapeClose;

export function useDismissableLayer(
  isOpen: boolean,
  onClose: () => void,
  containerRef: RefObject<HTMLElement | null>,
  options?: UseDismissableLayerOptions,
): void {
  const disabled = Boolean(options?.disabled);
  const active = isOpen && !disabled;
  const closeOnEscape = options?.closeOnEscape ?? true;
  const closeOnOutsideClick = options?.closeOnOutsideClick ?? true;
  const saving = Boolean(options?.saving);
  const ignoreWhileSaving = options?.ignoreWhileSaving ?? true;

  useEscapeClose(active && closeOnEscape, onClose, options);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const outsideOptsRef = useRef({
    saving,
    ignoreWhileSaving,
    ignoreRefs: options?.ignoreRefs,
    ignoreElements: options?.ignoreElements,
  });
  outsideOptsRef.current = {
    saving,
    ignoreWhileSaving,
    ignoreRefs: options?.ignoreRefs,
    ignoreElements: options?.ignoreElements,
  };

  useEffect(() => {
    if (!active || !closeOnOutsideClick) return;
    if (typeof document === "undefined" || typeof document.addEventListener !== "function") {
      return;
    }

    const eventName =
      typeof window !== "undefined" && "PointerEvent" in window
        ? "pointerdown"
        : "mousedown";

    const handleOutside = (e: Event) => {
      if (isLegalGateActive()) return;
      const opts = outsideOptsRef.current;
      if (opts.saving && opts.ignoreWhileSaving) return;

      const target = e.target;
      if (!target) return;
      if (typeof Node !== "undefined" && !(target instanceof Node)) return;

      const targetNode = target as Node;
      const container = containerRef.current;
      if (container && typeof container.contains === "function" && container.contains(targetNode)) {
        return;
      }

      if (opts.ignoreRefs) {
        for (const ref of opts.ignoreRefs) {
          const el = ref.current;
          if (el && typeof el.contains === "function" && el.contains(targetNode)) {
            return;
          }
        }
      }

      if (opts.ignoreElements) {
        for (const el of opts.ignoreElements) {
          if (el && typeof el.contains === "function" && el.contains(targetNode)) {
            return;
          }
        }
      }

      onCloseRef.current();
    };

    document.addEventListener(eventName, handleOutside, true);
    return () => {
      document.removeEventListener(eventName, handleOutside, true);
    };
  }, [active, closeOnOutsideClick, containerRef]);
}

export function useAppEscapeFallback(): void {
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
      if (layers.size > 0) return;
      if (isLegalGateActive() || hasOpenNativePopover()) return;
      if (typeof document === "undefined") return;

      const openDetails =
        typeof document.querySelectorAll === "function"
          ? Array.from(document.querySelectorAll("details[open]"))
          : [];

      if (openDetails.length > 0) {
        const activeEl = document.activeElement;
        const containing = activeEl
          ? openDetails.filter(
              (d) => typeof d.contains === "function" && d.contains(activeEl),
            )
          : [];
        const target =
          containing.length > 0
            ? containing[containing.length - 1]
            : openDetails[openDetails.length - 1];

        if (target) {
          const hadFocusInside =
            Boolean(activeEl) &&
            typeof target.contains === "function" &&
            target.contains(activeEl);
          (target as HTMLDetailsElement).open = false;
          if (typeof target.removeAttribute === "function") {
            target.removeAttribute("open");
          }
          if (hadFocusInside && typeof target.querySelector === "function") {
            const summary = target.querySelector("summary") as HTMLElement | null;
            if (summary && typeof summary.focus === "function") {
              summary.focus();
            }
          }
          e.preventDefault();
          return;
        }
      }

      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        typeof activeEl.closest === "function" &&
        activeEl.closest(".dropdown") &&
        typeof activeEl.blur === "function"
      ) {
        activeEl.blur();
        e.preventDefault();
      }
    };

    window.addEventListener("keydown", onKeyDown, false);
    return () => {
      window.removeEventListener("keydown", onKeyDown, false);
    };
  }, []);
}

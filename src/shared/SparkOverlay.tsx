import { useEffect, useRef, useState, type ReactNode } from "react";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import { jumpOriginCss, type JumpOrigin } from "@/motion/opsMotion";

export type SparkOverlaySize = "sm" | "md" | "lg";

const SIZE: Record<SparkOverlaySize, string> = {
  sm: "spark-overlay-panel-sm",
  md: "",
  lg: "spark-overlay-panel-lg",
};

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "audio[controls]",
  "video[controls]",
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

const activeOverlayStack: HTMLElement[] = [];

function isVisibleFocusableElement(el: HTMLElement): boolean {
  if (
    el.hasAttribute("disabled") ||
    Boolean((el as HTMLButtonElement).disabled)
  ) {
    return false;
  }
  if (typeof el.matches === "function") {
    try {
      if (el.matches(":disabled")) return false;
    } catch {
      // ignore unsupported pseudo-class in minimal test DOMs
    }
  }
  if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true") {
    return false;
  }
  const rawTabIndex = el.getAttribute("tabindex");
  if (rawTabIndex !== null) {
    const parsed = Number.parseInt(rawTabIndex, 10);
    if (!Number.isNaN(parsed) && parsed < 0) return false;
  }
  if (typeof el.closest === "function") {
    if (el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  }
  if (typeof el.checkVisibility === "function") {
    try {
      if (
        !el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true })
      ) {
        return false;
      }
    } catch {
      // fall through to computed-style walk
    }
  } else if (
    typeof window !== "undefined" &&
    typeof window.getComputedStyle === "function"
  ) {
    let cur: HTMLElement | null = el;
    while (cur) {
      const style = window.getComputedStyle(cur);
      if (style.display === "none" || style.visibility === "hidden") {
        return false;
      }
      cur = cur.parentElement;
    }
  }
  return true;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  if (typeof container.querySelectorAll !== "function") return [];
  try {
    return Array.from(
      container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    ).filter(isVisibleFocusableElement);
  } catch {
    return [];
  }
}

interface SparkOverlayDialogProps {
  onClose: () => void;
  origin: JumpOrigin | null;
  size: SparkOverlaySize;
  closeOnScrim: boolean;
  saving: boolean;
  labelledBy?: string;
  label?: string;
  children: ReactNode;
}

function SparkOverlayDialog({
  onClose,
  origin,
  size,
  closeOnScrim,
  saving,
  labelledBy,
  label,
  children,
}: SparkOverlayDialogProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  // Capture trigger element during initial render before React commits any autoFocus child.
  const [triggerOnMount] = useState<HTMLElement | null>(() =>
    typeof document !== "undefined"
      ? (document.activeElement as HTMLElement | null)
      : null,
  );

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || typeof document === "undefined") return;

    activeOverlayStack.push(panel);

    const isInsidePanel = (node: Node | null): boolean =>
      Boolean(
        node && typeof panel.contains === "function" && panel.contains(node),
      );

    const activeAtEffect = document.activeElement as HTMLElement | null;
    const prevEl =
      triggerOnMount && !isInsidePanel(triggerOnMount)
        ? triggerOnMount
        : activeAtEffect && !isInsidePanel(activeAtEffect)
          ? activeAtEffect
          : null;

    if (!isInsidePanel(activeAtEffect)) {
      const focusables = getFocusableElements(panel);
      const initialTarget = focusables[0] ?? panel;
      if (typeof initialTarget.focus === "function") {
        initialTarget.focus();
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || e.defaultPrevented) return;
      if (activeOverlayStack[activeOverlayStack.length - 1] !== panel) return;

      const focusables = getFocusableElements(panel);
      if (focusables.length === 0) {
        e.preventDefault();
        if (typeof panel.focus === "function") panel.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const activeInPanel = isInsidePanel(active);

      if (e.shiftKey) {
        if (!activeInPanel || active === first || active === panel) {
          e.preventDefault();
          if (typeof last.focus === "function") last.focus();
        }
      } else if (!activeInPanel || active === last) {
        e.preventDefault();
        if (typeof first.focus === "function") first.focus();
      }
    };

    if (typeof document.addEventListener === "function") {
      document.addEventListener("keydown", handleKeyDown);
    }

    return () => {
      if (typeof document.removeEventListener === "function") {
        document.removeEventListener("keydown", handleKeyDown);
      }
      const idx = activeOverlayStack.lastIndexOf(panel);
      if (idx !== -1) activeOverlayStack.splice(idx, 1);

      if (
        prevEl &&
        prevEl.isConnected &&
        !panel.isConnected &&
        typeof prevEl.focus === "function"
      ) {
        prevEl.focus();
      }
    };
  }, [triggerOnMount]);

  return (
    <div
      className="spark-overlay-scrim spark-overlay-scrim-enter"
      onClick={() => {
        if (closeOnScrim && !saving) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={label}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`spark-overlay-panel spark-overlay-panel-enter spark-scale ${SIZE[size]}`.trim()}
        style={{ transformOrigin: jumpOriginCss(origin) }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * Compact ops overlay: dim scrim fades; the panel scale+fades from the
 * trigger. Not a full-screen takeover. Escape closes; focus traps within
 * the panel and returns to the trigger on close; focus-visible rings via
 * opsMotion / Soft X CSS.
 */
export function SparkOverlay({
  open = true,
  onClose,
  origin = null,
  size = "md",
  closeOnScrim = true,
  priority = LAYER_PRIORITY.SHEET,
  saving = false,
  labelledBy,
  label,
  children,
}: {
  open?: boolean;
  onClose: () => void;
  origin?: JumpOrigin | null;
  size?: SparkOverlaySize;
  closeOnScrim?: boolean;
  priority?: number;
  saving?: boolean;
  labelledBy?: string;
  label?: string;
  children: ReactNode;
}) {
  useEscapeClose(open, onClose, { priority, saving });

  if (!open) return null;

  return (
    <SparkOverlayDialog
      onClose={onClose}
      origin={origin}
      size={size}
      closeOnScrim={closeOnScrim}
      saving={saving}
      labelledBy={labelledBy}
      label={label}
    >
      {children}
    </SparkOverlayDialog>
  );
}

export default SparkOverlay;

import { useEffect, useMemo, type ReactNode, type ReactPortal } from "react";
import { createPortal } from "react-dom";

/** Keys the layers answer to themselves. */
const LAYER_KEYS = new Set(["Escape", "Tab", "ArrowLeft", "ArrowRight", "+", "=", "-", "_", "0"]);

/**
 * Where a layer covers everything on screen: the document body, or the part of
 * the page being presented full screen, because nothing outside it shows then.
 * A video's own full screen holds the video and nothing else.
 */
function wholeWindow(): Element {
  const full = document.fullscreenElement;
  return full && !(full instanceof HTMLVideoElement) ? full : document.body;
}

/**
 * Puts a full-window layer straight into the document body.
 *
 * Inside a page, `position: fixed` is measured from the nearest ancestor with
 * a transform, filter or containment, and the page's own stacking context
 * keeps every z-index under the top bar and side menu. In the body neither
 * applies. React events still reach the component that opened the layer.
 *
 * The page's keyboard shortcuts wait while the layer is open. They would act
 * on a page nobody can see, or open the search box behind the layer. The keys
 * stop at the body, so a field or button in the layer still gets its own.
 * Cmd+P and Ctrl+P still print.
 */
export function useInBody(open: boolean): (layer: ReactNode) => ReactNode | ReactPortal {
  // Settled when the layer opens: moving it later would build it again.
  const place = useMemo(
    () => (open && typeof document !== "undefined" ? wholeWindow() : null),
    [open],
  );

  useEffect(() => {
    if (!open) return;
    const stop = (e: KeyboardEvent) => {
      const prints = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "p";
      if (!prints && !LAYER_KEYS.has(e.key)) e.stopPropagation();
    };
    document.body.addEventListener("keydown", stop);
    return () => document.body.removeEventListener("keydown", stop);
  }, [open]);

  return (layer) => (place ? createPortal(layer, place) : layer);
}

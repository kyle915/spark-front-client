import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal, Trash2 } from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";

const MENU_WIDTH = 224;
const MENU_HEIGHT = 48;

/** The ⋯ menu on a directory row. Portaled: the table scrolls and clips. */
const PersonRowMenu = ({
  name,
  onRemove,
}: {
  name: string;
  onRemove: () => void;
}) => {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const open = anchor !== null;
  const close = () => {
    setAnchor(null);
    triggerRef.current?.focus();
  };

  useDismissableLayer(open, close, menuRef, {
    priority: LAYER_PRIORITY.MENU,
    ignoreRefs: [triggerRef],
  });

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector("button")?.focus({ preventScroll: true });
    const drop = () => setAnchor(null);
    window.addEventListener("scroll", drop, { capture: true, passive: true });
    window.addEventListener("resize", drop);
    return () => {
      window.removeEventListener("scroll", drop, { capture: true });
      window.removeEventListener("resize", drop);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions for ${name}`}
        onClick={() =>
          setAnchor(open ? null : (triggerRef.current?.getBoundingClientRect() ?? null))
        }
        className="spark-row-overflow-btn shrink-0"
      >
        <MoreHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {anchor
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label={`Actions for ${name}`}
              className="spark-row-overflow-menu fixed z-[90]"
              style={{
                width: MENU_WIDTH,
                left: Math.max(12, anchor.right - MENU_WIDTH),
                top:
                  anchor.bottom + MENU_HEIGHT + 12 > window.innerHeight
                    ? anchor.top - MENU_HEIGHT - 6
                    : anchor.bottom + 6,
              }}
            >
              <button
                type="button"
                role="menuitem"
                className="spark-row-overflow-item is-danger"
                onClick={() => {
                  close();
                  onRemove();
                }}
              >
                <Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Remove from workspace</span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  );
};

export default PersonRowMenu;

import { Drawer } from "vaul";
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";

/**
 * Mobile-first bottom sheet or desktop right-edge slide-over drawer (vaul).
 * Prefer over centered modals for store profiles, wave builders, and share flows.
 */
export function SparkSheet({
  open,
  onOpenChange,
  title,
  eyebrow,
  side = "bottom",
  size = "md",
  dismissDisabled = false,
  headerActions,
  footer,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  eyebrow?: string;
  side?: "bottom" | "right";
  size?: "md" | "lg";
  dismissDisabled?: boolean;
  headerActions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  useEscapeClose(open, () => onOpenChange(false), {
    priority: LAYER_PRIORITY.SHEET,
    saving: dismissDisabled,
  });

  const isRight = side === "right";
  const contentClass = isRight
    ? `spark-sheet-content spark-sheet-content--right${
        size === "lg" ? " spark-sheet-content--right-lg" : ""
      } spark-scale outline-none flex flex-col`
    : "spark-sheet-content spark-scale outline-none flex flex-col";

  return (
    <Drawer.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && dismissDisabled) return;
        onOpenChange(next);
      }}
      direction={isRight ? "right" : "bottom"}
      shouldScaleBackground={!isRight}
      handleOnly={isRight}
      repositionInputs={!isRight}
      dismissible={!dismissDisabled}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="spark-sheet-scrim" />
        <Drawer.Content
          className={contentClass}
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => {
            // A message, and its Undo, sits above the panel. Pressing it is not leaving.
            // The message may be gone from the page by now, so ask it, not where it was.
            if ((e.target as Element | null)?.closest?.("[data-spark-alert]")) e.preventDefault();
          }}
          onCloseAutoFocus={(e) => {
            if (
              typeof document !== "undefined" &&
              document.querySelector('[data-vaul-drawer][data-state="open"]')
            ) {
              e.preventDefault();
            }
          }}
        >
          {!isRight ? <div className="spark-sheet-handle" aria-hidden /> : null}
          <div
            className={`spark-sheet-header flex items-center gap-3${
              isRight ? " pt-3.5 pb-3 px-5" : ""
            }`}
          >
            <div className="min-w-0 flex-1">
              <Drawer.Title className="spark-sheet-title display font-semibold truncate">
                {title}
              </Drawer.Title>
              {eyebrow ? (
                <Drawer.Description className="spark-sheet-eyebrow text-xs font-medium mt-0.5">
                  {eyebrow}
                </Drawer.Description>
              ) : (
                <Drawer.Description className="sr-only">{title}</Drawer.Description>
              )}
            </div>
            {headerActions ? (
              <div className="flex items-center gap-2 shrink-0">{headerActions}</div>
            ) : null}
            <button
              type="button"
              className="spark-sheet-close inline-flex items-center gap-1.5 text-xs font-medium shrink-0 px-2.5 py-1.5 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label="Close"
              disabled={dismissDisabled}
              aria-disabled={dismissDisabled ? "true" : undefined}
              onClick={() => {
                if (!dismissDisabled) onOpenChange(false);
              }}
            >
              <X size={16} strokeWidth={1.85} aria-hidden="true" />
              <span className="mono text-xs opacity-75">Esc</span>
            </button>
          </div>
          <div
            className={`spark-sheet-body overflow-y-auto flex-1${
              isRight ? " px-5 py-4" : ""
            }`}
          >
            {children}
          </div>
          {footer ? (
            <div
              className="spark-sheet-footer shrink-0 px-5 py-3"
              style={{
                background: "var(--spark-surface)",
                borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
                paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))",
              }}
            >
              {footer}
            </div>
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

export default SparkSheet;

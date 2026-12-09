import type { ReactNode } from "react";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import { jumpOriginCss, type JumpOrigin } from "@/motion/opsMotion";

export type SparkOverlaySize = "sm" | "md" | "lg";

const SIZE: Record<SparkOverlaySize, string> = {
  sm: "spark-overlay-panel-sm",
  md: "",
  lg: "spark-overlay-panel-lg",
};

/**
 * Compact ops overlay: dim scrim fades; the panel scale+fades from the
 * trigger. Not a full-screen takeover. Escape closes; focus-visible rings
 * via opsMotion / Soft X CSS.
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
    <div
      className="spark-overlay-scrim spark-overlay-scrim-enter"
      onClick={() => {
        if (closeOnScrim && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={label}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`spark-overlay-panel spark-overlay-panel-enter ${SIZE[size]}`.trim()}
        style={{ transformOrigin: jumpOriginCss(origin) }}
      >
        {children}
      </div>
    </div>
  );
}

export default SparkOverlay;

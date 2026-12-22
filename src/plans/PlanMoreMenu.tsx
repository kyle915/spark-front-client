import { useRef, useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";

/** The "…" button for things people need now and then. */
export function PlanMoreMenu({
  label,
  children,
}: {
  label: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const close = () => setOpen(false);
  useDismissableLayer(open, close, ref, { priority: LAYER_PRIORITY.MENU });
  return (
    <div className="relative" ref={ref}>
      <SparkGhostButton
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={label}
      >
        <MoreHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />
      </SparkGhostButton>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-60 rounded-[14px] border border-spark-border bg-spark-surface p-1.5 shadow-lg z-40"
        >
          {children(close)}
        </div>
      ) : null}
    </div>
  );
}

export default PlanMoreMenu;

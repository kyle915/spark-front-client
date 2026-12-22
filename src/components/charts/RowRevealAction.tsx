import { useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";

/**
 * A row's secondary button. With a pointer it appears when the row (`group/row`)
 * is hovered or focused; on touch a small More button reveals it.
 */
export const RowRevealAction: React.FC<{ label: string; children: ReactNode }> = ({
  label,
  children,
}) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="shrink-0 print:hidden">
      <div
        className={`${open ? "" : "hidden"} [@media(hover:hover)]:block [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 motion-reduce:transition-none`}
      >
        {children}
      </div>
      {open ? null : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`More actions for ${label}`}
          className="[@media(hover:hover)]:hidden inline-flex items-center justify-center w-9 h-9 rounded-[8px] border-0 bg-transparent cursor-pointer text-spark-secondary"
        >
          <MoreHorizontal size={16} strokeWidth={1.9} aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

export default RowRevealAction;

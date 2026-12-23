import { useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";

/** A full-size touch target that adds no height to its row, gone when there is no action to reveal. */
const MoreButton: React.FC<{ label: string; onClick: () => void; className: string }> = ({
  label,
  onClick,
  className,
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={`More actions for ${label}`}
    className={`${className} [:empty+&]:hidden! print:hidden! shrink-0 inline-flex items-center justify-center w-11 h-11 -my-[3px] rounded-[8px] border-0 bg-transparent cursor-pointer text-spark-secondary`}
  >
    <MoreHorizontal size={16} strokeWidth={1.9} aria-hidden="true" />
  </button>
);

/**
 * A row's secondary button. With a pointer it appears when the row (`group/row`)
 * is hovered or focused; on touch, and in a list too narrow to keep the row's
 * name clear, a More button reveals it on its own line.
 */
export const RowRevealAction: React.FC<{
  label: string;
  /** Lay it over the row, clear of its numbers, instead of keeping a gap beside every row. The list is the container. */
  overRow?: boolean;
  children: ReactNode;
}> = ({ label, overRow = false, children }) => {
  const [open, setOpen] = useState(false);
  if (overRow) {
    return (
      <>
        <div
          className={`${open ? "flex" : "hidden"} basis-full justify-end print:hidden! @min-[26rem]:[@media(hover:hover)]:flex @min-[26rem]:[@media(hover:hover)]:absolute @min-[26rem]:[@media(hover:hover)]:right-[8.5rem] @min-[26rem]:[@media(hover:hover)]:z-[2] @min-[26rem]:[@media(hover:hover)]:opacity-0 @min-[26rem]:[@media(hover:hover)]:transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 motion-reduce:transition-none rounded-[8px]`}
          style={{ background: "var(--spark-surface)" }}
        >
          {children}
        </div>
        {open ? null : <MoreButton label={label} onClick={() => setOpen(true)} className="@min-[26rem]:[@media(hover:hover)]:hidden" />}
      </>
    );
  }
  return (
    <div className="shrink-0 print:hidden">
      <div
        className={`${open ? "" : "hidden"} [@media(hover:hover)]:block [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 motion-reduce:transition-none`}
      >
        {children}
      </div>
      {open ? null : (
        <MoreButton label={label} onClick={() => setOpen(true)} className="-ml-3.5 [@media(hover:hover)]:hidden" />
      )}
    </div>
  );
};

export default RowRevealAction;
